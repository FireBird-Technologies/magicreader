from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import settings

_connect_args = {"check_same_thread": False} if settings.database_url.startswith("sqlite") else {}
engine = create_engine(settings.database_url, connect_args=_connect_args, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def add_missing_columns() -> None:
    """Tiny forward-only migration: add any nullable/defaulted columns that models gained
    since the table was created, so an existing database keeps working."""
    from sqlalchemy import inspect, text

    insp = inspect(engine)
    with engine.begin() as conn:
        for table in Base.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {c["name"] for c in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name in have:
                    continue
                ddl = f'ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)}'
                default = getattr(col.default, "arg", None)
                if isinstance(default, bool):
                    # Postgres wants true/false for a boolean; SQLite stores 1/0
                    ddl += f" DEFAULT {str(default).lower()}" if engine.dialect.name == "postgresql" else f" DEFAULT {int(default)}"
                elif isinstance(default, (str, int, float)):
                    ddl += f" DEFAULT '{default}'" if isinstance(default, str) else f" DEFAULT {default}"
                conn.execute(text(ddl))


def migrate_book_ids() -> None:
    """One-time move from UUID book ids to numbers (SQLite). Books are numbered 1, 2, 3...
    in the order they were made; pages keep their own ids and follow their book. It runs in
    one transaction, and finishes a move that an earlier run left half done (old tables
    named _books_uuid and _pages_uuid). The database file is copied to
    <name>.before-numeric-ids first, and an existing copy is never overwritten."""
    import logging
    import os
    import shutil
    from sqlalchemy import inspect
    from sqlalchemy.schema import CreateIndex, CreateTable

    log = logging.getLogger(__name__)
    insp = inspect(engine)
    resume = insp.has_table("_books_uuid")
    if not resume:
        if not insp.has_table("books"):
            return
        id_type = next(str(c["type"]).upper() for c in insp.get_columns("books") if c["name"] == "id")
        if "INT" in id_type:
            return
    if not settings.database_url.startswith("sqlite"):
        log.warning("books.id is not an integer yet; migrate it by hand on this database")
        return

    path = engine.url.database
    if path and path != ":memory:" and not os.path.exists(f"{path}.before-numeric-ids"):
        shutil.copy2(path, f"{path}.before-numeric-ids")
    books, pages = Base.metadata.tables["books"], Base.metadata.tables["pages"]
    ddl = lambda el: str(el.compile(dialect=engine.dialect))
    quoted = lambda cols, prefix="": ", ".join(f'{prefix}"{c}"' for c in cols)  # pages has a column named index

    raw = engine.raw_connection()
    db = raw.driver_connection
    old_level = db.isolation_level
    db.isolation_level = None  # this function opens and closes the transaction itself, DDL included
    cur = db.cursor()
    try:
        cur.execute("BEGIN")
        if not resume:
            # the old tables move aside; their indexes would clash with the new ones' names
            for t in ("pages", "books"):
                for (name,) in cur.execute("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name=? AND name NOT LIKE 'sqlite_autoindex%'", (t,)).fetchall():
                    cur.execute(f'DROP INDEX "{name}"')
            cur.execute("ALTER TABLE pages RENAME TO _pages_uuid")
            cur.execute("ALTER TABLE books RENAME TO _books_uuid")
        have = {r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        for table in (books, pages):
            if table.name not in have:
                cur.execute(ddl(CreateTable(table)))
                for index in table.indexes:
                    cur.execute(ddl(CreateIndex(index)))
        # books made since a half-done run keep their numbers; the old ones follow on
        start = cur.execute("SELECT COALESCE(MAX(id), 0) FROM books").fetchone()[0]
        cur.execute("CREATE TEMP TABLE _book_ids AS SELECT id AS old_id, ? + ROW_NUMBER() OVER (ORDER BY created_at, id) AS new_id FROM _books_uuid", (start,))
        bcols = [c.name for c in books.columns if c.name != "id"]
        cur.execute(f"INSERT INTO books (id, {quoted(bcols)}) SELECT m.new_id, {quoted(bcols, 'o.')} FROM _books_uuid o JOIN _book_ids m ON m.old_id = o.id")
        pcols = [c.name for c in pages.columns if c.name != "book_id"]
        cur.execute(f"INSERT INTO pages (book_id, {quoted(pcols)}) SELECT m.new_id, {quoted(pcols, 'o.')} FROM _pages_uuid o JOIN _book_ids m ON m.old_id = o.book_id")
        moved = cur.execute("SELECT COUNT(*) FROM _book_ids").fetchone()[0]
        cur.execute("DROP TABLE _pages_uuid")
        cur.execute("DROP TABLE _books_uuid")
        cur.execute("DROP TABLE _book_ids")
        cur.execute("COMMIT")
    except Exception:
        cur.execute("ROLLBACK")
        log.exception("could not move book ids to numbers; nothing was changed")
        raise
    finally:
        db.isolation_level = old_level
        raw.close()
    log.info("book ids are numbers now: %s books renumbered (backup: %s.before-numeric-ids)", moved, path)


def relax_not_null() -> None:
    """Let a column the models now allow to be empty be empty in the database too.
    Postgres and others drop NOT NULL in place. SQLite can't, so the table is rebuilt. Rows, ids and
    indexes are kept, in one transaction; the database file is copied to
    <name>.before-nullable-columns first. A table that has columns the models no
    longer know is left alone, so nothing is ever dropped."""
    import logging
    import os
    import shutil
    from sqlalchemy import MetaData, inspect
    from sqlalchemy.schema import CreateIndex, CreateTable

    log = logging.getLogger(__name__)
    insp = inspect(engine)
    if not settings.database_url.startswith("sqlite"):
        # other databases can drop NOT NULL in place, which keeps every row as it is
        from sqlalchemy import text
        with engine.begin() as conn:
            for table in Base.metadata.sorted_tables:
                if not insp.has_table(table.name):
                    continue
                have = {c["name"]: c for c in insp.get_columns(table.name)}
                for col in table.columns:
                    if col.nullable and not col.primary_key and col.name in have and not have[col.name]["nullable"]:
                        conn.execute(text(f'ALTER TABLE "{table.name}" ALTER COLUMN "{col.name}" DROP NOT NULL'))
                        log.info("%s.%s now allows empty values", table.name, col.name)
        return
    targets = []
    for table in Base.metadata.sorted_tables:
        if not insp.has_table(table.name):
            continue
        have = {c["name"]: c for c in insp.get_columns(table.name)}
        loose = [c.name for c in table.columns if c.nullable and not c.primary_key and c.name in have and not have[c.name]["nullable"]]
        if not loose:
            continue
        extra = set(have) - {c.name for c in table.columns}
        if extra:
            log.warning("%s: %s should allow empty values, but the table has columns the app doesn't know (%s); left as it is",
                        table.name, ", ".join(loose), ", ".join(sorted(extra)))
            continue
        targets.append((table, list(have)))
    if not targets:
        return

    path = engine.url.database
    if path and path != ":memory:" and not os.path.exists(f"{path}.before-nullable-columns"):
        shutil.copy2(path, f"{path}.before-nullable-columns")
    ddl = lambda el: str(el.compile(dialect=engine.dialect))
    raw = engine.raw_connection()
    db = raw.driver_connection
    old_level = db.isolation_level
    db.isolation_level = None
    cur = db.cursor()
    fk_was = cur.execute("PRAGMA foreign_keys").fetchone()[0]
    cur.execute("PRAGMA foreign_keys=OFF")  # SQLite's own recipe for rebuilding a table; can't change inside a transaction
    try:
        cur.execute("BEGIN")
        for table, cols in targets:
            tmp = f"_rebuild_{table.name}"
            cur.execute(f'DROP TABLE IF EXISTS "{tmp}"')
            cur.execute(ddl(CreateTable(table.to_metadata(MetaData(), name=tmp))))
            names = ", ".join(f'"{c}"' for c in cols)
            cur.execute(f'INSERT INTO "{tmp}" ({names}) SELECT {names} FROM "{table.name}"')
            before = cur.execute(f'SELECT COUNT(*) FROM "{table.name}"').fetchone()[0]
            after = cur.execute(f'SELECT COUNT(*) FROM "{tmp}"').fetchone()[0]
            if before != after:
                raise RuntimeError(f"{table.name}: copied {after} of {before} rows")
            cur.execute(f'DROP TABLE "{table.name}"')
            cur.execute(f'ALTER TABLE "{tmp}" RENAME TO "{table.name}"')
            for index in table.indexes:
                cur.execute(ddl(CreateIndex(index)))
            log.info("%s rebuilt so empty values are allowed (%s rows kept)", table.name, after)
        problems = cur.execute("PRAGMA foreign_key_check").fetchall()
        if problems:
            raise RuntimeError(f"rows pointing at missing rows after the rebuild: {problems[:5]}")
        cur.execute("COMMIT")
    except Exception:
        cur.execute("ROLLBACK")
        log.exception("could not rebuild tables to allow empty values; nothing was changed")
        raise
    finally:
        cur.execute(f"PRAGMA foreign_keys={'ON' if fk_was else 'OFF'}")
        db.isolation_level = old_level
        raw.close()


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
