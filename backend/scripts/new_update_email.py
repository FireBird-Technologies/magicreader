"""Schedule a product update email, or send yourself a preview of one.

    python scripts/new_update_email.py --subject "What's new" --body-file update.txt
    python scripts/new_update_email.py --subject "What's new" --body-file update.txt --preview you@example.com

Options: --filter all|free|paid (default all), --batch-size N (default 50 a day),
--send-hour 0-23 in UTC (default UPDATE_EMAIL_SEND_HOUR). Run from the backend folder.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import Base, SessionLocal, engine  # noqa: E402
from app.models import UpdateEmail  # noqa: E402
from app.services.email import send_update_email  # noqa: E402

p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
p.add_argument("--subject", required=True)
p.add_argument("--body-file", required=True, type=Path)
p.add_argument("--filter", default="all", choices=["all", "free", "paid"])
p.add_argument("--batch-size", type=int, default=50)
p.add_argument("--send-hour", type=int, default=-1, help="UTC hour 0-23; -1 uses UPDATE_EMAIL_SEND_HOUR")
p.add_argument("--preview", metavar="EMAIL", help="send one copy to this address only, and schedule nothing")
a = p.parse_args()
body = a.body_file.read_text(encoding="utf-8").strip()

if a.preview:
    send_update_email(a.preview, "", a.subject, body)
    print(f"Preview sent to {a.preview}. Nothing was scheduled.")
    sys.exit()

Base.metadata.create_all(bind=engine, tables=[UpdateEmail.__table__])
with SessionLocal() as db:
    row = UpdateEmail(subject=a.subject, body=body, user_filter=a.filter, batch_size=a.batch_size, send_hour=a.send_hour)
    db.add(row)
    db.commit()
    print(f"Scheduled update email {row.id}: '{a.subject}' to {a.filter} users, {a.batch_size} a day.")
