"""The Admin page: who has signed up, what they're taking, which certificates were issued — read-only.
Admins are the confirmed accounts named in ADMIN_EMAILS (security.is_admin); everyone else gets 403."""

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import func, or_, select, union_all
from sqlalchemy.orm import Session

from ..config import get_settings
from ..content.loader import registry
from ..db import get_db
from ..models import Certificate, Enrollment, FocusSession, ProblemProgress, ProjectSubmission, QuizAttempt, User
from ..security import is_admin, require_admin

router = APIRouter(prefix="/api/admin", tags=["admin"])
settings = get_settings()
Admin = Annotated[User, Depends(require_admin)]
DB = Annotated[Session, Depends(get_db)]


def _topic_title(slug: str) -> str:
    topic = registry.topics.get(slug)
    return topic.title if topic else slug


def _activity():
    """(user_id, when) for everything a learner does that leaves a row: quizzes, projects, solved problems, focus time."""
    return union_all(
        select(QuizAttempt.user_id.label("user_id"), QuizAttempt.created_at.label("at")),
        select(ProjectSubmission.user_id, ProjectSubmission.created_at),
        select(ProblemProgress.user_id, ProblemProgress.created_at),
        select(FocusSession.user_id, FocusSession.created_at),
    ).subquery()


@router.get("/overview")
def overview(_: Admin, db: DB):
    now = datetime.now(UTC)
    week, month = now - timedelta(days=7), now - timedelta(days=30)
    act = _activity()
    count = lambda q: db.scalar(q) or 0  # noqa: E731
    by_course = db.execute(
        select(Enrollment.topic_slug, func.count()).group_by(Enrollment.topic_slug).order_by(func.count().desc())
    ).all()
    certs = db.execute(
        select(Certificate.code, Certificate.name, Certificate.topic_slug, Certificate.issued_at)
        .order_by(Certificate.issued_at.desc()).limit(10)
    ).all()
    return {
        "users": count(select(func.count()).select_from(User)),
        "verified": count(select(func.count()).select_from(User).where(User.email_verified_at.is_not(None))),
        "new_7d": count(select(func.count()).select_from(User).where(User.created_at >= week)),
        "new_30d": count(select(func.count()).select_from(User).where(User.created_at >= month)),
        "active_7d": count(select(func.count(func.distinct(act.c.user_id))).where(act.c.at >= week)),
        "enrollments": count(select(func.count()).select_from(Enrollment)),
        "certificates": count(select(func.count()).select_from(Certificate)),
        "courses": [{"slug": s, "title": _topic_title(s), "enrolled": n} for s, n in by_course],
        "recent_certificates": [{"code": c, "name": n, "course": _topic_title(t), "issued_at": at} for c, n, t, at in certs],
    }


class AdminUserOut(BaseModel):
    id: int
    name: str
    email: str
    created_at: datetime
    email_verified: bool
    is_admin: bool
    enrollments: int
    certificates: int
    quizzes: int
    projects: int
    last_active: datetime | None


@router.get("/users")
def users(
    _: Admin,
    db: DB,
    q: Annotated[str, Query(max_length=200)] = "",
    sort: Literal["newest", "oldest", "active", "name"] = "newest",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
):
    def per_user(model, column="user_id"):
        col = getattr(model, column)
        return select(col.label("uid"), func.count().label("n")).group_by(col).subquery()

    enr, cer, quiz, proj = per_user(Enrollment), per_user(Certificate), per_user(QuizAttempt), per_user(ProjectSubmission)
    act = _activity()
    last = select(act.c.user_id.label("uid"), func.max(act.c.at).label("at")).group_by(act.c.user_id).subquery()
    where = []
    if q.strip():
        like = f"%{q.strip().lower()}%"
        where.append(or_(func.lower(User.email).like(like), func.lower(User.name).like(like)))
    order = {
        "newest": [User.created_at.desc()],
        "oldest": [User.created_at.asc()],
        "active": [last.c.at.desc().nulls_last(), User.id.desc()],
        "name": [func.lower(User.name).asc()],
    }[sort]
    rows = db.execute(
        select(User, func.coalesce(enr.c.n, 0), func.coalesce(cer.c.n, 0), func.coalesce(quiz.c.n, 0),
               func.coalesce(proj.c.n, 0), last.c.at)
        .outerjoin(enr, enr.c.uid == User.id).outerjoin(cer, cer.c.uid == User.id)
        .outerjoin(quiz, quiz.c.uid == User.id).outerjoin(proj, proj.c.uid == User.id)
        .outerjoin(last, last.c.uid == User.id)
        .where(*where).order_by(*order).offset(offset).limit(limit)
    ).all()
    total = db.scalar(select(func.count()).select_from(User).where(*where)) or 0
    return {
        "total": total,
        "users": [
            AdminUserOut(id=u.id, name=u.name, email=u.email, created_at=u.created_at,
                         email_verified=u.email_verified_at is not None, is_admin=is_admin(u),
                         enrollments=e, certificates=c, quizzes=qz, projects=p, last_active=la)
            for u, e, c, qz, p, la in rows
        ],
    }


@router.post("/reload-content")
def reload_content(_: Admin):
    """Re-read topic YAML from disk (handy while authoring new topics)."""
    registry.load(settings.content_dir, settings.project_pass_mark)
    return {"topics": list(registry.topics)}
