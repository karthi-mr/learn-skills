"""Make (or remove) the SkillForge admin account from the server's command line.

    docker compose exec backend python -m app.create_admin admin@yourdomain.com --name "Site admin"
    docker compose exec backend python -m app.create_admin --list
    docker compose exec backend python -m app.create_admin old-admin@yourdomain.com --revoke

The password is asked for on the terminal (never on the command line, so it stays out of your shell history).
An existing account is promoted and keeps its password unless you pass --reset-password. The admin account counts
as confirmed, so it can open the Admin page straight away. Nothing in the web app can make an account an admin.
"""

from __future__ import annotations

import argparse
import getpass
import sys
from datetime import UTC, datetime

from sqlalchemy import select

from .db import SessionLocal, engine, wait_for_db
from .migrate import run_migrations
from .models import AdminAction, User
from .passwords import password_problem, same_as_email
from .security import hash_password


def _ask_password(email: str) -> str:
    for _ in range(3):
        pw = getpass.getpass("Password for the admin account: ")
        problem = password_problem(pw) or ("Don't use the email address as the password" if same_as_email(pw, email) else None)
        if problem:
            print(f"  {problem}.", file=sys.stderr)
            continue
        if getpass.getpass("Type it again: ") != pw:
            print("  The two passwords don't match.", file=sys.stderr)
            continue
        return pw
    raise SystemExit("No password set — run the command again.")


def _log(db, user: User, action: str) -> None:
    db.add(AdminAction(admin_id=user.id, admin_email=user.email, action=action, target=user.email,
                       detail="from the server's command line"))


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="python -m app.create_admin", description=__doc__.split("\n\n")[0])
    ap.add_argument("email", nargs="?", help="the admin account's email address")
    ap.add_argument("--name", default="Admin", help="display name for a new account (default: Admin)")
    ap.add_argument("--reset-password", action="store_true", help="set a new password for an existing account")
    ap.add_argument("--revoke", action="store_true", help="take admin rights away from this account")
    ap.add_argument("--list", action="store_true", help="show the admin accounts")
    args = ap.parse_args(argv)

    wait_for_db()
    run_migrations(engine)
    with SessionLocal() as db:
        if args.list:
            admins = db.scalars(select(User).where(User.is_admin.is_(True)).order_by(User.id)).all()
            print("\n".join(f"{u.email}  ({u.name})" for u in admins) or "No admin account yet.")
            return 0
        if not args.email or "@" not in args.email:
            ap.error("give the admin account's email address")
        email = args.email.strip().lower()
        user = db.scalar(select(User).where(User.email == email))

        if args.revoke:
            if user is None or not user.is_admin:
                print(f"{email} isn't an admin account.")
                return 1
            user.is_admin = False
            _log(db, user, "admin.revoke")
            db.commit()
            print(f"{email} is no longer an admin. (Accounts named in ADMIN_EMAILS stay admins until you remove them there.)")
            return 0

        if user is None:
            user = User(name=args.name.strip()[:120] or "Admin", email=email, password_hash=hash_password(_ask_password(email)))
            db.add(user)
            created = True
        else:
            created = False
            if args.reset_password:
                user.password_hash = hash_password(_ask_password(email))
        user.is_admin = True
        user.email_verified_at = user.email_verified_at or datetime.now(UTC)
        db.flush()
        _log(db, user, "admin.create" if created else "admin.promote")
        db.commit()
        print(f"{'Created' if created else 'Made'} the admin account {email}. Sign in with it and open Admin from the account menu.")
        return 0


if __name__ == "__main__":
    raise SystemExit(main())
