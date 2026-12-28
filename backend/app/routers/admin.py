"""The Admin page: who has signed up, what they're taking, which certificates were issued, prices, coupons,
payments, course access, the activity log and the course builder.
Admins are the admin account made with `python -m app.create_admin` (plus any confirmed account named in
ADMIN_EMAILS — security.is_admin); everyone else gets 403. Every change an admin makes is logged (app/audit.py)."""

import secrets
from datetime import UTC, date, datetime, time, timedelta
from typing import Annotated, Literal

import yaml
from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from pydantic import BaseModel, Field, ValidationError, model_validator
from sqlalchemy import func, or_, select, union_all
from sqlalchemy.orm import Session

from .. import (
    audit,
    backup_restore,
    course_insights,
    custom_courses,
    lesson_edits,
    lesson_feedback,
    payments,
    pricing,
    sales,
    signed_codes,
    system_status,
)
from ..config import get_settings
from ..content.loader import registry
from ..db import get_db
from ..models import (
    AdminAction,
    Certificate,
    Coupon,
    CouponRedemption,
    CourseImage,
    CoursePrice,
    CourseUnlock,
    CustomCourse,
    Enrollment,
    FocusSession,
    PassPlan,
    PaymentOrder,
    ProblemProgress,
    ProjectSubmission,
    PublicProfile,
    QuizAttempt,
    SignedCode,
    User,
)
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


@router.get("/status")
def server_status(_: Admin, db: DB, request: Request):
    """Is everything working? Database, code sandbox, backups, email, recent errors and alerts (app/system_status.py)."""
    return system_status.report(db, request.app.version)


@router.get("/backups")
def backups(_: Admin):
    """The backups that can be restored (newest first), whether restoring works here, and the latest restore."""
    ready, why = backup_restore.service_ready()
    return {"ready": ready, "reason": why, "backups": backup_restore.list_backups(), "restore": backup_restore.status()}


class RestoreIn(BaseModel):
    name: str = Field(max_length=80)
    confirm: str = Field(max_length=20, description='Must be "RESTORE"')


@router.post("/backups/restore")
def restore_backup(body: RestoreIn, admin: Admin):
    """Replace the whole database with a backup. The backup service saves the current database first; the site
    answers 503 until it's done (app/backup_restore.py). Logged in the activity log once it has finished."""
    if body.confirm != "RESTORE":
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, 'Type RESTORE to confirm.')
    try:
        return backup_restore.ask(body.name, admin.email)
    except backup_restore.RestoreError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from e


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
    paid = select(func.coalesce(func.sum(PaymentOrder.amount_paise), 0)).where(PaymentOrder.status == "paid")
    by_method = dict(db.execute(select(CourseUnlock.method, func.count()).group_by(CourseUnlock.method)).all())
    return {
        "revenue_paise": count(paid),
        "revenue_30d_paise": count(paid.where(PaymentOrder.paid_at >= month)),
        "sales": count(select(func.count()).select_from(PaymentOrder).where(PaymentOrder.status == "paid")),
        "sales_7d": count(select(func.count()).select_from(PaymentOrder).where(PaymentOrder.status == "paid",
                                                                              PaymentOrder.paid_at >= week)),
        "unlocks_by_method": by_method,
        "payments_enabled": payments.enabled(),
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
def reload_content(admin: Admin, db: DB):
    """Re-read topic YAML from disk (handy while authoring new topics), plus the published courses built here."""
    registry.load(settings.content_dir, settings.project_pass_mark)
    custom_courses.refresh(db)
    lesson_edits.apply(db)
    audit.record(db, admin, "content.reload", detail=f"{len(registry.topics)} courses")
    db.commit()
    return {"topics": list(registry.topics)}


# ---------------------------------------------------------------- prices
@router.get("/pricing")
def course_prices(_: Admin, db: DB):
    prices = pricing.set_prices(db)
    sales = dict(db.execute(select(PaymentOrder.topic_slug, func.count()).where(PaymentOrder.status == "paid")
                            .group_by(PaymentOrder.topic_slug)).all())
    revenue = dict(db.execute(select(PaymentOrder.topic_slug, func.sum(PaymentOrder.amount_paise))
                              .where(PaymentOrder.status == "paid").group_by(PaymentOrder.topic_slug)).all())
    unlocks = dict(db.execute(select(CourseUnlock.topic_slug, func.count()).group_by(CourseUnlock.topic_slug)).all())
    out = []
    for slug, topic in registry.topics.items():
        p, d = prices[slug], pricing.default_price(topic)
        out.append({"slug": slug, "title": topic.title, "tier": pricing.tier_of(topic), "modules": len(topic.modules),
                    "price_paise": p.price_paise, "xp_cost": p.xp_cost, "custom": p.custom,
                    "default_price_paise": d.price_paise, "default_xp_cost": d.xp_cost,
                    "sales": sales.get(slug, 0), "revenue_paise": revenue.get(slug, 0) or 0, "unlocks": unlocks.get(slug, 0)})
    return out


class PaidIn(BaseModel):
    paid: bool


def _paid_out(db: Session) -> dict:
    return {**pricing.paid_status(db), "payments_enabled": payments.enabled()}


@router.get("/paid-courses")
def paid_courses(_: Admin, db: DB):
    """The "Paid courses" switch, and how many enrollments would stay free if it were turned on."""
    return _paid_out(db)


@router.put("/paid-courses")
def set_paid_courses(body: PaidIn, admin: Admin, db: DB):
    """Charge for courses, or make every course free. People who enrolled while courses were free keep them."""
    changed = body.paid != pricing.paid_courses(db)
    kept = pricing.set_paid_courses(db, body.paid)
    if changed:
        audit.record(db, admin, "price.mode", "Paid courses on" if body.paid else "Every course free",
                     f"{kept} enrollments made while free stay free" if body.paid else "prices are kept for later")
    db.commit()
    return {**_paid_out(db), "kept": kept}


class PriceIn(BaseModel):
    price_rupees: int = Field(ge=0, le=100_000)          # 0 = free for everyone
    xp_cost: int = Field(ge=0, le=1_000_000)             # 0 = can't be unlocked with XP


def _known(slug: str):
    topic = registry.topic(slug)
    if topic is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Course not found")
    return topic


@router.put("/pricing/{topic_slug}")
def set_price(topic_slug: str, body: PriceIn, admin: Admin, db: DB):
    _known(topic_slug)
    row = db.get(CoursePrice, topic_slug) or CoursePrice(topic_slug=topic_slug)
    row.price_paise, row.xp_cost, row.updated_at = body.price_rupees * 100, body.xp_cost, datetime.now(UTC)
    db.add(row)
    audit.record(db, admin, "price.set", _topic_title(topic_slug), f"₹{body.price_rupees} or {body.xp_cost} XP")
    db.commit()
    return {"slug": topic_slug, "price_paise": row.price_paise, "xp_cost": row.xp_cost, "custom": True}


@router.delete("/pricing/{topic_slug}")
def reset_price(topic_slug: str, admin: Admin, db: DB):
    topic = _known(topic_slug)
    row = db.get(CoursePrice, topic_slug)
    if row is not None:
        db.delete(row)
        audit.record(db, admin, "price.reset", topic.title, "back to the default price")
        db.commit()
    d = pricing.default_price(topic)
    return {"slug": topic_slug, "price_paise": d.price_paise, "xp_cost": d.xp_cost, "custom": False}


# ---------------------------------------------------------------- sales and all-access passes
@router.get("/sales")
def sales_report(_: Admin, db: DB, days: Annotated[int, Query(ge=7, le=365)] = 30):
    return sales.sales(db, days)


def _plan_out(p: PassPlan) -> dict:
    return {"slug": p.slug, "title": p.title, "days": p.days, "price_paise": p.price_paise, "active": p.active}


@router.get("/pass-plans")
def pass_plans(_: Admin, db: DB):
    return [_plan_out(p) for p in pricing.plans(db, active_only=False)]


class PassPlanIn(BaseModel):
    price_rupees: int = Field(ge=1, le=1_000_000)
    active: bool = True


@router.put("/pass-plans/{slug}")
def set_pass_plan(slug: str, body: PassPlanIn, admin: Admin, db: DB):
    plan = db.get(PassPlan, slug)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such pass")
    plan.price_paise, plan.active = body.price_rupees * 100, body.active
    audit.record(db, admin, "pass.price", f"All-access pass · {plan.title}",
                 f"₹{body.price_rupees} for {plan.days} days, {'on sale' if body.active else 'not on sale'}")
    db.commit()
    return _plan_out(plan)


class GivePassIn(BaseModel):
    plan: str = Field(max_length=16)


@router.post("/users/{user_id}/pass")
def give_pass(user_id: int, body: GivePassIn, admin: Admin, db: DB):
    """Give a learner an all-access pass (free). It starts now, or after the pass they already have."""
    u = _user(db, user_id)
    plan = db.get(PassPlan, body.plan)
    if plan is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such pass")
    row = pricing.grant_pass(db, u.id, plan, "admin")
    audit.record(db, admin, "pass.give", u.email, f"{plan.title} pass until {row.ends_at:%d %b %Y}")
    db.commit()
    return {"ends_at": pricing._aware(row.ends_at).isoformat()}


@router.delete("/users/{user_id}/pass/{pass_id}")
def take_back_pass(user_id: int, pass_id: int, admin: Admin, db: DB):
    """End one of a learner's passes now. Courses they unlocked one by one, and their progress, stay."""
    u = _user(db, user_id)
    row = next((p for p in pricing.open_passes(db, u.id) if p.id == pass_id), None)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That pass has already ended")
    plan = db.get(PassPlan, row.plan)
    was = pricing._aware(row.ends_at)
    pricing.take_back_pass(db, row)
    audit.record(db, admin, "pass.take", u.email,
                 f"{plan.title if plan else row.plan} pass ({'paid' if row.method == 'paid' else 'free'}), was until {was:%d %b %Y}")
    db.commit()
    ends = pricing.pass_ends_at(db, u.id)
    return {"ends_at": ends.isoformat() if ends else None}


# ---------------------------------------------------------------- lesson feedback
@router.get("/feedback")
def feedback_report(_: Admin, db: DB, topic: Annotated[str, Query(max_length=100)] = ""):
    return lesson_feedback.report(db, topic or None)


class ProfileHideIn(BaseModel):
    hidden: bool


@router.put("/users/{user_id}/profile")
def hide_profile(user_id: int, body: ProfileHideIn, admin: Admin, db: DB):
    """Take a learner's public page down (or allow it again). They can't turn it back on themselves."""
    u = _user(db, user_id)
    row = db.scalar(select(PublicProfile).where(PublicProfile.user_id == u.id))
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This learner has no public profile")
    if body.hidden != (row.hidden_at is not None):
        row.hidden_at = datetime.now(UTC) if body.hidden else None
        audit.record(db, admin, "profile.hide" if body.hidden else "profile.show", u.email, f"/u/{row.handle}")
        db.commit()
    return {"handle": row.handle, "public": row.public, "hidden": row.hidden_at is not None}


# ---------------------------------------------------------------- coupons
def _coupon_out(c: Coupon, uses: int) -> dict:
    topic = registry.topic(c.topic_slug) if c.topic_slug else None
    expired = c.valid_until is not None and (c.valid_until if c.valid_until.tzinfo else c.valid_until.replace(tzinfo=UTC)) < datetime.now(UTC)
    used_up = c.max_uses is not None and uses >= c.max_uses
    return {"id": c.id, "code": c.code, "percent_off": c.percent_off, "amount_off_paise": c.amount_off_paise,
            "topic_slug": c.topic_slug, "course": topic.title if topic else None, "max_uses": c.max_uses, "uses": uses,
            "valid_until": c.valid_until, "active": c.active, "featured": c.featured, "note": c.note, "created_at": c.created_at,
            "label": pricing.describe_coupon(c),
            "state": "off" if not c.active else "expired" if expired else "used up" if used_up else "live"}


@router.get("/coupons")
def list_coupons(_: Admin, db: DB):
    uses = dict(db.execute(select(CouponRedemption.coupon_id, func.count()).group_by(CouponRedemption.coupon_id)).all())
    return [_coupon_out(c, uses.get(c.id, 0)) for c in db.scalars(select(Coupon).order_by(Coupon.created_at.desc()))]


class CouponIn(BaseModel):
    code: str = Field(min_length=4, max_length=20)
    percent_off: int | None = Field(default=None, ge=1, le=100)
    amount_off_rupees: int | None = Field(default=None, ge=1, le=100_000)
    topic_slug: str | None = Field(default=None, max_length=100)        # None = every course
    max_uses: int | None = Field(default=None, ge=1, le=1_000_000)
    valid_until: date | None = None                                     # the last day it works (India time)
    featured: bool = False                                              # show it to learners on course cards
    note: str = Field(default="", max_length=200)

    @model_validator(mode="after")
    def _one_discount(self) -> "CouponIn":
        if (self.percent_off is None) == (self.amount_off_rupees is None):
            raise ValueError("Give either a percentage or a rupee amount off")
        return self


IST = timedelta(hours=5, minutes=30)


@router.post("/coupons", status_code=status.HTTP_201_CREATED)
def create_coupon(body: CouponIn, admin: Admin, db: DB):
    code = pricing.normalize_code(body.code)
    if not pricing.CODE_RE.match(code):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Codes are 4–20 letters, digits, - or _ (e.g. WELCOME20).")
    if body.topic_slug:
        _known(body.topic_slug)
    if code.startswith(signed_codes.LOCAL_PREFIX):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Codes starting with P- are kept for signed codes from other copies.")
    if db.scalar(select(Coupon.id).where(Coupon.code == code)):
        raise HTTPException(status.HTTP_409_CONFLICT, f"There's already a coupon called {code}.")
    until = None
    if body.valid_until:       # works through the end of that day in India
        until = datetime.combine(body.valid_until, time(23, 59, 59), tzinfo=UTC) - IST
        if until < datetime.now(UTC):
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "The last day is already past.")
    c = Coupon(code=code, percent_off=body.percent_off,
               amount_off_paise=body.amount_off_rupees * 100 if body.amount_off_rupees else None,
               topic_slug=body.topic_slug or None, max_uses=body.max_uses, valid_until=until, featured=body.featured,
               note=body.note.strip())
    db.add(c)
    audit.record(db, admin, "coupon.create", code, pricing.describe_coupon(c) + (f" · {_topic_title(c.topic_slug)}" if c.topic_slug else ""))
    db.commit()
    return _coupon_out(c, 0)


# ---------------------------------------------------------------- signed unlock codes (for other copies)
class SignedCodeIn(BaseModel):
    topic_slug: str | None = Field(default=None, max_length=100)        # None = every course
    bound_kind: Literal["install", "email"]
    bound_to: str = Field(min_length=3, max_length=255)
    last_day: date
    note: str = Field(default="", max_length=200)


def _signed_out(r: SignedCode) -> dict:
    return {"id": r.id, "name": signed_codes.LOCAL_PREFIX + r.code_id, "topic_slug": r.topic_slug,
            "course": _topic_title(r.topic_slug) if r.topic_slug else "Every course", "bound_kind": r.bound_kind,
            "bound_to": r.bound_to, "last_day": r.last_day.isoformat(), "note": r.note, "created_by": r.created_by,
            "created_at": r.created_at, "cancelled_at": r.cancelled_at, "cancelled_by": r.cancelled_by,
            "in_image": r.code_id in signed_codes.cancelled_in_image()}


@router.get("/signed-codes")
def list_signed_codes(_: Admin, db: DB):
    """This copy's install ID, whether it can check and make signed codes, and the codes made here."""
    rows = db.scalars(select(SignedCode).order_by(SignedCode.created_at.desc(), SignedCode.id.desc()).limit(200))
    return {"install_id": signed_codes.install_id(db), **signed_codes.signing_state(), "codes": [_signed_out(r) for r in rows]}


@router.post("/signed-codes", status_code=status.HTTP_201_CREATED)
def make_signed_code(body: SignedCodeIn, admin: Admin, db: DB):
    """A free-course code for another copy of SkillForge (tied to its install ID, or to one learner's email)."""
    if body.topic_slug:
        _known(body.topic_slug)
    if body.last_day < (datetime.now(UTC) + IST).date():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "The last day is already past.")
    if body.last_day > (datetime.now(UTC) + IST).date() + timedelta(days=366):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Pick a last day within a year — a cancelled code keeps working on other copies until they update.")
    bound_to = body.bound_to.strip()
    kind = signed_codes.KIND_INSTALL if body.bound_kind == "install" else signed_codes.KIND_EMAIL
    if kind == signed_codes.KIND_EMAIL:
        bound_to = bound_to.lower()
        if "@" not in bound_to or " " in bound_to:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "That doesn't look like an email address.")
    try:
        text, code = signed_codes.make(kind=kind, bound_to=bound_to, last_day=body.last_day, topic_slug=body.topic_slug)
    except signed_codes.CodeError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from None
    if kind == signed_codes.KIND_INSTALL:
        bound_to = signed_codes.install_label(bound_to)
    row = SignedCode(code_id=code.id, topic_slug=body.topic_slug or None, bound_kind=body.bound_kind, bound_to=bound_to,
                     last_day=body.last_day, note=body.note.strip(), created_by=admin.email)
    db.add(row)
    audit.record(db, admin, "signed_code.create", signed_codes.LOCAL_PREFIX + code.id,
                 f"Free {_topic_title(body.topic_slug) if body.topic_slug else 'every course'} · for "
                 f"{signed_codes.describe(kind, bound_to)} · until {body.last_day.isoformat()}")
    db.commit()
    return {"code": text, "record": _signed_out(row)}


@router.post("/signed-codes/{code_id}/cancel")
def cancel_signed_code(code_id: int, admin: Admin, db: DB):
    """Cancel a code made here. This copy refuses it at once; other copies refuse it once they update to an image
    published after this (scripts/publish.sh adds it to app/cancelled_codes.txt). Courses it already opened stay open."""
    row = db.get(SignedCode, code_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such code.")
    if row.cancelled_at is None:
        row.cancelled_at, row.cancelled_by = datetime.now(UTC), admin.email
        audit.record(db, admin, "signed_code.cancel", signed_codes.LOCAL_PREFIX + row.code_id,
                     f"For {signed_codes.describe(signed_codes.KIND_INSTALL if row.bound_kind == 'install' else signed_codes.KIND_EMAIL, row.bound_to)}"
                     f" · {_topic_title(row.topic_slug) if row.topic_slug else 'every course'}")
        db.commit()
    return _signed_out(row)


class CouponPatch(BaseModel):
    active: bool | None = None
    featured: bool | None = None


@router.patch("/coupons/{coupon_id}")
def toggle_coupon(coupon_id: int, body: CouponPatch, admin: Admin, db: DB):
    c = db.get(Coupon, coupon_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Coupon not found")
    if body.active is not None:
        c.active = body.active
    if body.featured is not None:
        c.featured = body.featured
    changes = [f"{k} {'on' if v else 'off'}" for k, v in (("active", body.active), ("featured", body.featured)) if v is not None]
    audit.record(db, admin, "coupon.update", c.code, ", ".join(changes))
    db.commit()
    return _coupon_out(c, pricing.coupon_uses(db, c.id))


@router.delete("/coupons/{coupon_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_coupon(coupon_id: int, admin: Admin, db: DB):
    c = db.get(Coupon, coupon_id)
    if c is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Coupon not found")
    if pricing.coupon_uses(db, c.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "This coupon has been used, so it stays on record — switch it off instead.")
    db.delete(c)
    audit.record(db, admin, "coupon.delete", c.code)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------------------------------------------------------------- payments
@router.get("/payments")
def list_payments(_: Admin, db: DB, offset: Annotated[int, Query(ge=0)] = 0,
                  limit: Annotated[int, Query(ge=1, le=100)] = 50):
    from .shop import order_title, receipt_no
    q = select(PaymentOrder, Coupon.code).outerjoin(Coupon, Coupon.id == PaymentOrder.coupon_id).where(PaymentOrder.status == "paid")
    rows = db.execute(q.order_by(PaymentOrder.paid_at.desc()).offset(offset).limit(limit)).all()
    total = db.scalar(select(func.count()).select_from(PaymentOrder).where(PaymentOrder.status == "paid")) or 0
    return {"total": total, "payments": [
        {"id": o.id, "receipt": receipt_no(o), "email": o.email, "user_id": o.user_id,
         "course": order_title(o), "kind": o.kind, "referral": o.referral,
         "list_price_paise": o.list_price_paise, "discount_paise": o.discount_paise, "amount_paise": o.amount_paise,
         "coupon": code, "payment_id": o.razorpay_payment_id, "paid_at": o.paid_at}
        for o, code in rows]}


# ---------------------------------------------------------------- a learner's courses
def _user(db: Session, user_id: int) -> User:
    u = db.get(User, user_id)
    if u is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Learner not found")
    return u


@router.get("/users/{user_id}/access")
def user_access(user_id: int, _: Admin, db: DB):
    u = _user(db, user_id)
    rows = {r.topic_slug: r for r in db.scalars(select(CourseUnlock).where(CourseUnlock.user_id == u.id))}
    prices = pricing.all_prices(db)
    ends = pricing.pass_ends_at(db, u.id)
    titles = {p.slug: p.title for p in pricing.plans(db, active_only=False)}
    profile = db.scalar(select(PublicProfile).where(PublicProfile.user_id == u.id))
    return {"user": {"id": u.id, "name": u.name, "email": u.email},
            "pass_ends_at": ends.isoformat() if ends else None,
            "passes": [{"id": p.id, "title": titles.get(p.plan, p.plan), "paid": p.method == "paid", "amount_paise": p.amount_paise,
                        "starts_at": pricing._aware(p.starts_at).isoformat(), "ends_at": pricing._aware(p.ends_at).isoformat()}
                       for p in pricing.open_passes(db, u.id)],
            "profile": {"handle": profile.handle, "public": profile.public, "hidden": profile.hidden_at is not None} if profile else None,
            "pass_plans": [_plan_out(p) for p in pricing.plans(db, active_only=False)], "courses": [
        {"slug": slug, "title": t.title, "free": prices[slug].free, "unlocked": slug in rows or prices[slug].free,
         "method": rows[slug].method if slug in rows else ("free" if prices[slug].free else None),
         "method_label": pricing.METHOD_LABEL.get(rows[slug].method) if slug in rows else None,
         "at": rows[slug].created_at if slug in rows else None}
        for slug, t in registry.topics.items()]}


@router.post("/users/{user_id}/access/{topic_slug}")
def grant_access(user_id: int, topic_slug: str, admin: Admin, db: DB):
    u = _user(db, user_id)
    topic = _known(topic_slug)
    pricing.grant(db, u.id, topic_slug, "admin")
    audit.record(db, admin, "access.grant", u.email, topic.title)
    db.commit()
    return {"slug": topic_slug, "unlocked": True}


@router.delete("/users/{user_id}/access/{topic_slug}")
def revoke_access(user_id: int, topic_slug: str, admin: Admin, db: DB):
    """Take a course away (e.g. after a refund in the Razorpay dashboard). Their progress is kept."""
    u = _user(db, user_id)
    topic = _known(topic_slug)
    row = db.scalar(select(CourseUnlock).where(CourseUnlock.user_id == u.id, CourseUnlock.topic_slug == topic_slug))
    if row is not None:
        db.delete(row)            # XP spent on it is given back (the balance is earned − spent)
        audit.record(db, admin, "access.revoke", u.email, topic.title)
        db.commit()
    return {"slug": topic_slug, "unlocked": False}


# ---------------------------------------------------------------- activity log
@router.get("/activity")
def activity(_: Admin, db: DB, offset: Annotated[int, Query(ge=0)] = 0, limit: Annotated[int, Query(ge=1, le=100)] = 50,
             action: Annotated[str, Query(max_length=60)] = ""):
    """What admins changed, newest first. `action` filters by prefix: "coupon", "course", "price", "access"…"""
    q = select(AdminAction)
    if action:
        q = q.where(AdminAction.action.startswith(action))
    total = db.scalar(select(func.count()).select_from(q.subquery())) or 0
    rows = db.scalars(q.order_by(AdminAction.created_at.desc(), AdminAction.id.desc()).offset(offset).limit(limit)).all()
    return {"total": total, "items": [
        {"id": r.id, "at": r.created_at, "admin": r.admin_email, "action": r.action, "target": r.target, "detail": r.detail}
        for r in rows]}


# ---------------------------------------------------------------- course builder
def _course(db: Session, slug: str) -> CustomCourse:
    row = db.get(CustomCourse, slug)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Course not found")
    return row


def _checked(body: custom_courses.CourseIn, slug: str) -> dict:
    data = custom_courses.normalise(body, slug)
    try:
        custom_courses.check(data)
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    return data


def _course_out(row: CustomCourse) -> dict:
    return {**custom_courses.summary(row), "data": row.data}


@router.get("/courses")
def list_courses(_: Admin, db: DB):
    rows = db.scalars(select(CustomCourse).order_by(CustomCourse.updated_at.desc())).all()
    enrolled = dict(db.execute(select(Enrollment.topic_slug, func.count())
                               .where(Enrollment.topic_slug.in_([r.slug for r in rows])).group_by(Enrollment.topic_slug)).all()) if rows else {}
    return [{**custom_courses.summary(r), "enrolled": enrolled.get(r.slug, 0)} for r in rows]


@router.get("/courses/{slug}")
def get_course(slug: str, _: Admin, db: DB):
    return _course_out(_course(db, slug))


@router.post("/courses", status_code=status.HTTP_201_CREATED)
def create_course(body: custom_courses.CourseIn, admin: Admin, db: DB):
    """Save a new course as a draft (learners don't see it until it's published)."""
    wanted = (body.slug or "").lower() or custom_courses.slugify(body.title, "course")
    if not custom_courses.SLUG_RE.match(wanted):
        raise HTTPException(422, "The course address can use a–z, 0–9 and dashes (e.g. intro-to-git).")
    if wanted in registry.file_topics or db.get(CustomCourse, wanted) is not None or wanted.startswith("__"):
        raise HTTPException(status.HTTP_409_CONFLICT, f"There's already a course at /learn/{wanted} — pick another address.")
    data = _checked(body, wanted)
    row = CustomCourse(slug=wanted, title=data["title"], data=data, published=False, created_by=admin.id)
    db.add(row)
    audit.record(db, admin, "course.create", data["title"], f"/learn/{wanted} · draft")
    db.commit()
    return _course_out(row)


@router.put("/courses/{slug}")
def update_course(slug: str, body: custom_courses.CourseIn, admin: Admin, db: DB):
    """Save changes. A published course updates for learners straight away (lesson and module addresses are kept)."""
    row = _course(db, slug)
    data = _checked(body, slug)
    row.data, row.title, row.updated_at = data, data["title"], datetime.now(UTC)
    audit.record(db, admin, "course.update", data["title"], f"{len(data['modules'])} modules" + (" · live" if row.published else " · draft"))
    db.commit()
    if row.published:
        custom_courses.refresh(db)
    return _course_out(row)


class PublishIn(BaseModel):
    published: bool


@router.post("/courses/{slug}/publish")
def publish_course(slug: str, body: PublishIn, admin: Admin, db: DB):
    row = _course(db, slug)
    if body.published:
        try:
            custom_courses.check(row.data)
        except ValueError as exc:
            raise HTTPException(422, str(exc)) from exc
    row.published, row.updated_at = body.published, datetime.now(UTC)
    audit.record(db, admin, "course.publish" if body.published else "course.unpublish", row.title, f"/learn/{slug}")
    db.commit()
    custom_courses.refresh(db)
    return _course_out(row)


@router.delete("/courses/{slug}", status_code=status.HTTP_204_NO_CONTENT)
def delete_course(slug: str, admin: Admin, db: DB):
    row = _course(db, slug)
    if row.published:
        raise HTTPException(status.HTTP_409_CONFLICT, "Unpublish the course first — learners can still see it.")
    if db.scalar(select(func.count()).select_from(Enrollment).where(Enrollment.topic_slug == slug)):
        raise HTTPException(status.HTTP_409_CONFLICT, "Learners have enrolled in this course, so it stays on record — keep it unpublished instead.")
    db.delete(row)
    audit.record(db, admin, "course.delete", row.title, f"/learn/{slug}")
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _free_slug(db: Session, base: str) -> str:
    base = custom_courses.slugify(base, "course")[:44].strip("-") or "course"
    slug, n = base, 2
    while slug in registry.file_topics or db.get(CustomCourse, slug) is not None:
        slug, n = f"{base}-{n}", n + 1
    return slug


@router.post("/courses/{slug}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_course(slug: str, admin: Admin, db: DB):
    """A draft copy to start a new course from (lesson and module addresses are kept inside the copy)."""
    src = _course(db, slug)
    new = _free_slug(db, f"{slug}-copy")
    data = {**src.data, "slug": new, "title": f"Copy of {src.title}"[:120]}
    row = CustomCourse(slug=new, title=data["title"], data=data, published=False, created_by=admin.id)
    db.add(row)
    audit.record(db, admin, "course.duplicate", src.title, f"→ /learn/{new} · draft")
    db.commit()
    return _course_out(row)


@router.get("/courses/{slug}/export")
def export_course(slug: str, _: Admin, db: DB):
    """The whole course as one YAML file (the builder's format) — a backup, or to import on another server."""
    row = _course(db, slug)
    text = "# SkillForge course — import it under Admin → Courses → Import\n" + yaml.safe_dump(
        row.data, sort_keys=False, allow_unicode=True, width=120)
    return Response(text, media_type="application/x-yaml; charset=utf-8",
                    headers={"Content-Disposition": f'attachment; filename="{slug}.course.yaml"'})


class ImportIn(BaseModel):
    text: str = Field(min_length=1, max_length=1_500_000)


@router.post("/courses/import", status_code=status.HTTP_201_CREATED)
def import_course(body: ImportIn, admin: Admin, db: DB):
    """Make a draft from an exported .course.yaml. A taken address gets a free one (e.g. intro-to-git-2)."""
    try:
        raw = yaml.safe_load(body.text)
    except yaml.YAMLError as exc:
        mark = getattr(exc, "problem_mark", None)
        where = f" (line {mark.line + 1})" if mark else ""
        raise HTTPException(422, f"That file isn't valid YAML{where} — export a course from SkillForge and import that file.") from exc
    if not isinstance(raw, dict) or "modules" not in raw:
        raise HTTPException(422, "That isn't a SkillForge course file — it needs a title and modules (use Export on a course).")
    try:
        parsed = custom_courses.CourseIn.model_validate(raw)
    except ValidationError as exc:
        raise HTTPException(422, [{"loc": ["body", *e["loc"]], "msg": e["msg"]} for e in exc.errors()]) from exc
    slug = _free_slug(db, parsed.slug or parsed.title)
    data = _checked(parsed, slug)
    row = CustomCourse(slug=slug, title=data["title"], data=data, published=False, created_by=admin.id)
    db.add(row)
    audit.record(db, admin, "course.import", data["title"], f"/learn/{slug} · draft")
    db.commit()
    return _course_out(row)


# ---------------------------------------------------------------- lesson pictures
@router.post("/images", status_code=status.HTTP_201_CREATED)
def upload_image(admin: Admin, db: DB, file: Annotated[UploadFile, File()]):
    """A picture for a lesson (PNG, JPEG, GIF or WebP, up to 2 MB). Returns the markdown to put in the lesson."""
    from .media import MAX_IMAGE_BYTES, sniff_image
    data = file.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(413, "That picture is over 2 MB — make it smaller (e.g. save it as a JPEG) and try again.")
    kind = sniff_image(data)
    if kind is None:
        raise HTTPException(415, "Use a PNG, JPEG, GIF or WebP picture.")
    name = (file.filename or "picture").rsplit("/", 1)[-1][:200]
    img = CourseImage(id=secrets.token_hex(16), content_type=kind, data=data, size=len(data), name=name, created_by=admin.id)
    db.add(img)
    audit.record(db, admin, "image.upload", name, f"{len(data) // 1024} KB")
    db.commit()
    alt = name.rsplit(".", 1)[0].replace("-", " ").replace("_", " ").strip() or "picture"
    url = f"/api/media/{img.id}"
    return {"id": img.id, "url": url, "markdown": f"![{alt}]({url})", "size": len(data)}


# ---------------------------------------------------------------- insights
@router.get("/insights/courses")
def insight_courses(_: Admin):
    return [{"slug": slug, "title": t.title, "built_here": registry.is_custom(slug)} for slug, t in registry.topics.items()]


@router.get("/insights/{topic_slug}")
def course_insight(topic_slug: str, _: Admin, db: DB):
    topic = _known(topic_slug)
    return {"slug": topic.slug, "title": topic.title, "funnel": course_insights.funnel(db, topic),
            "questions": course_insights.question_stats(db, topic)}


# ---------------------------------------------------------------- built-in lessons (app/lesson_edits.py)
class LessonEditIn(BaseModel):
    title: str = Field(max_length=lesson_edits.MAX_TITLE)
    summary: str = Field(default="", max_length=lesson_edits.MAX_SUMMARY)
    content: str = Field(max_length=lesson_edits.MAX_CONTENT)


@router.get("/lessons")
def lesson_tree(admin: Admin, db: DB):
    """Every built-in course → modules → lessons, marking the edited ones."""
    return lesson_edits.tree(db)


@router.get("/lessons/{topic_slug}/{module_slug}/{section_slug}")
def lesson_get(topic_slug: str, module_slug: str, section_slug: str, admin: Admin, db: DB):
    return lesson_edits.get(db, topic_slug, module_slug, section_slug)


@router.put("/lessons/{topic_slug}/{module_slug}/{section_slug}")
def lesson_save(topic_slug: str, module_slug: str, section_slug: str, body: LessonEditIn, admin: Admin, db: DB):
    edited = lesson_edits.save(db, topic_slug, module_slug, section_slug, body.title, body.summary, body.content, admin.email)
    audit.record(db, admin, "lesson.edit" if edited else "lesson.reset", f"{topic_slug}/{module_slug}/{section_slug}",
                 body.title[:200])
    db.commit()
    lesson_edits.apply(db)
    return lesson_edits.get(db, topic_slug, module_slug, section_slug)


@router.delete("/lessons/{topic_slug}/{module_slug}/{section_slug}")
def lesson_reset(topic_slug: str, module_slug: str, section_slug: str, admin: Admin, db: DB):
    if lesson_edits.reset(db, topic_slug, module_slug, section_slug):
        audit.record(db, admin, "lesson.reset", f"{topic_slug}/{module_slug}/{section_slug}", "back to the course file")
        db.commit()
        lesson_edits.apply(db)
    return lesson_edits.get(db, topic_slug, module_slug, section_slug)
