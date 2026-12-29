"""List recent feedback and ratings, newest first.

    python scripts/feedback.py            # the last 50
    python scripts/feedback.py --all
    python scripts/feedback.py --ratings  # ratings only, with the average

Run from the backend folder.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import SessionLocal  # noqa: E402
from app.models import Book, Feedback  # noqa: E402

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--all", action="store_true")
p.add_argument("--ratings", action="store_true")
a = p.parse_args()

with SessionLocal() as db:
    q = db.query(Feedback).order_by(Feedback.created_at.desc())
    q = q.filter(Feedback.kind == "rating") if a.ratings else q.filter(Feedback.kind != "rating_skipped")
    rows = q.all() if a.all else q.limit(50).all()
    if a.ratings and rows:
        print(f"{len(rows)} ratings, average {sum(r.rating for r in rows) / len(rows):.2f} of 5\n")
    for r in rows:
        when = r.created_at.strftime("%Y-%m-%d %H:%M")
        who = r.email or "anonymous"
        if r.kind == "rating":
            book = db.get(Book, r.book_id) if r.book_id else None
            head = f"{'*' * r.rating}{'.' * (5 - r.rating)}  {book.title if book else 'a deleted book'}"
        else:
            head = f"feedback from {r.page or 'the app'}"
        print(f"[{when}] {who}  {head}")
        if r.message:
            print("    " + r.message.replace("\n", "\n    "))
