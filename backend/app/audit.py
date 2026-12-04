"""The admin activity log (Admin → Activity): one row per change an admin makes. Readable by admins only."""

from sqlalchemy.orm import Session

from .models import AdminAction, User


def record(db: Session, admin: User, action: str, target: str = "", detail: str = "") -> None:
    """Add a log row to the session — it's saved with the change it describes (the caller commits)."""
    db.add(AdminAction(admin_id=admin.id, admin_email=admin.email, action=action[:60], target=str(target)[:200],
                       detail=str(detail)[:500]))
