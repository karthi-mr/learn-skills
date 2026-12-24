"""Course prices (India, in rupees, all taxes included) and the ways to unlock a course: pay (Razorpay), spend XP,
use a 100% coupon, or be given it by an admin. Module 1 of every course is a free preview.

Money is kept in paise (integers). XP: what you've earned never goes down (your level comes from it); unlocking a
course with XP spends from your balance = earned − spent + referral rewards.

All of this applies only while the admin's "Paid courses" switch is on (Admin → Overview, paid_courses below). It's
off by default: every course is then free, and all_prices / price_of answer 0, so nothing can ask for money.

An all-access pass (pass_plans, access_passes) opens every course while it lasts: paid once for 30 or 365 days, no
automatic renewal. Courses unlocked on their own stay open after a pass ends; the rest lock again.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, literal, select, union_all
from sqlalchemy.orm import Session

from .content.loader import Topic, registry
from .models import (
    AccessPass,
    Coupon,
    CouponRedemption,
    CoursePrice,
    CourseUnlock,
    Enrollment,
    PassPlan,
    ProjectHint,
    ReferralReward,
    SiteInfo,
    User,
)
from .security import is_admin

# ---------------------------------------------------------------- default prices
# By size: short courses are 6 modules / ~7 hours, standard 8–12 modules / 12–20 hours, large 20+ hours.
# XP: finishing a standard course well earns ~5,500 XP, so about 1½ courses' worth of learning buys the next one.
TIERS: dict[str, tuple[int, int]] = {          # tier → (rupees, XP)
    "short": (249, 4_000),
    "standard": (449, 7_500),
    "large": (599, 10_000),
}
COURSE_TIER = {
    "sql-postgres": "short", "docker-kubernetes": "short", "aws-cloud": "short", "ai-llm-engineering": "short",
    "numpy-pandas": "short", "matplotlib-seaborn": "short", "networking-security": "short", "spreadsheets": "short",
    "python": "standard", "javascript": "standard", "html-css": "standard", "linux": "standard",
    "git-cicd": "standard", "fastapi": "standard", "flask": "standard", "interview-prep": "standard", "redis": "standard", "mongodb": "standard", "celery": "standard", "django": "standard", "math-ai-dsa": "standard",
    "machine-learning": "standard", "statistics": "standard",
    "dsa": "large", "react": "large", "system-design": "large", "typescript": "large",
}
METHOD_LABEL = {"paid": "Paid", "xp": "Unlocked with XP", "coupon": "Free with a coupon", "admin": "Given by an admin",
                "legacy": "Enrolled before prices", "free": "Free course", "pass": "All-access pass"}


def tier_of(topic: Topic) -> str:
    return COURSE_TIER.get(topic.slug) or ("short" if len(topic.modules) <= 6 else "standard")


@dataclass(frozen=True)
class Price:
    price_paise: int
    xp_cost: int                 # 0 = can't be unlocked with XP
    custom: bool = False         # an admin changed it

    @property
    def free(self) -> bool:
        return self.price_paise == 0


def default_price(topic: Topic) -> Price:
    rupees, xp = TIERS[tier_of(topic)]
    return Price(rupees * 100, xp)


def price_of_default(topic_slug: str) -> Price:
    topic = registry.topic(topic_slug)
    return default_price(topic) if topic else Price(0, 0)


# ---------------------------------------------------------------- the "Paid courses" switch
FREE = Price(0, 0)
PAID_KEY, FREE_SINCE_KEY = "paid_courses", "courses_free_since"


def paid_courses(db: Session) -> bool:
    """Whether courses cost money on this copy. Off until an admin turns it on."""
    row = db.get(SiteInfo, PAID_KEY)
    return row is not None and row.value == "on"


def _joined_free(db: Session) -> list[tuple[int, str]]:
    """(learner, course) enrollments made since courses became free that have no unlock of their own."""
    since = db.get(SiteInfo, FREE_SINCE_KEY)
    q = select(Enrollment.user_id, Enrollment.topic_slug).where(
        ~select(CourseUnlock.id).where(CourseUnlock.user_id == Enrollment.user_id,
                                       CourseUnlock.topic_slug == Enrollment.topic_slug).exists())
    if since is not None:                                 # no row: free since the start
        q = q.where(Enrollment.created_at >= datetime.fromisoformat(since.value))
    return [(u, t) for u, t in db.execute(q)]


def paid_status(db: Session) -> dict[str, bool | int]:
    on = paid_courses(db)
    return {"paid": on, "joined_free": 0 if on else len(_joined_free(db))}


def set_paid_courses(db: Session, on: bool) -> int:
    """Turn prices on or off (the caller commits). Turning them on lets everyone who enrolled while courses were free
    keep those courses; returns how many. Nothing anyone bought, and no price, is lost either way."""
    if on == paid_courses(db):
        return 0
    kept = _joined_free(db) if on else []
    for user_id, slug in kept:
        grant(db, user_id, slug, "legacy")
    db.merge(SiteInfo(key=PAID_KEY, value="on" if on else "off"))
    if not on:
        db.merge(SiteInfo(key=FREE_SINCE_KEY, value=_now().isoformat()))
    return len(kept)


def all_prices(db: Session) -> dict[str, Price]:
    """What each course costs learners now: nothing while courses are free."""
    return set_prices(db) if paid_courses(db) else dict.fromkeys(registry.topics, FREE)


def set_prices(db: Session) -> dict[str, Price]:
    """The prices the admin set (or the defaults), whether or not they're being charged."""
    custom = {r.topic_slug: r for r in db.scalars(select(CoursePrice))}
    out = {}
    for slug, topic in registry.topics.items():
        r = custom.get(slug)
        out[slug] = Price(r.price_paise, r.xp_cost, True) if r else default_price(topic)
    return out


def price_of(db: Session, topic_slug: str) -> Price:
    if not paid_courses(db):
        return FREE
    topic = registry.topic(topic_slug)
    r = db.get(CoursePrice, topic_slug)
    return Price(r.price_paise, r.xp_cost, True) if r else default_price(topic)


def rupees(paise: int) -> str:
    r = paise / 100
    return f"₹{r:,.0f}" if paise % 100 == 0 else f"₹{r:,.2f}"


# ---------------------------------------------------------------- access
def unlocked_topics(db: Session, user: User, prices: dict[str, Price] | None = None) -> set[str]:
    """Courses fully open to the learner: unlocked ones plus any an admin made free. Admins have every course open."""
    prices = prices or all_prices(db)
    if is_admin(user):
        return set(prices) | set(registry.topics)
    # one query (the dashboard counts them): the learner's unlocks, plus a marker row while a pass is active
    rows = union_all(
        select(CourseUnlock.topic_slug.label("slug")).where(CourseUnlock.user_id == user.id),
        select(literal(PASS_MARK).label("slug")).where(AccessPass.user_id == user.id, AccessPass.ends_at > _now(),
                                                         AccessPass.starts_at <= _now()),
    )
    mine = set(db.scalars(rows))
    if PASS_MARK in mine:
        return set(prices) | set(registry.topics)
    return mine | {slug for slug, p in prices.items() if p.free}


def is_preview_module(topic: Topic, module_slug: str | None) -> bool:
    return bool(module_slug and topic.modules and topic.modules[0].slug == module_slug)


def locked_message(db: Session, topic: Topic) -> str:
    p = price_of(db, topic.slug)
    how = f"{rupees(p.price_paise)}" + (f" or {p.xp_cost:,} XP" if p.xp_cost else "")
    return (f"{topic.title} is locked — module 1 is a free preview. Unlock the course ({how}) "
            "to keep going.")


def require_access(db: Session, user: User, topic_slug: str, module_slug: str | None = None) -> None:
    """Module 1 is open to everyone (enrolled); the rest of the course, its exam and certificate need an unlock."""
    topic = registry.topic(topic_slug)
    if topic is None or is_preview_module(topic, module_slug):
        return
    if price_of(db, topic_slug).free or is_admin(user):
        return
    if db.scalar(select(CourseUnlock.id).where(CourseUnlock.user_id == user.id, CourseUnlock.topic_slug == topic_slug)):
        return
    if active_pass(db, user) is not None:
        return
    raise HTTPException(status.HTTP_402_PAYMENT_REQUIRED, locked_message(db, topic))


# ---------------------------------------------------------------- all-access passes
PASS_MARK = "*pass*"


def _now() -> datetime:
    return datetime.now(UTC)


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)


def active_pass(db: Session, user: User) -> AccessPass | None:
    """The pass open right now (the one that ends last), if any."""
    now = _now()
    return db.scalar(select(AccessPass).where(AccessPass.user_id == user.id, AccessPass.starts_at <= now,
                                              AccessPass.ends_at > now).order_by(AccessPass.ends_at.desc()).limit(1))


def pass_ends_at(db: Session, user_id: int) -> datetime | None:
    """When the learner's all-access ends, counting passes bought ahead (None if they have none now or later)."""
    end = db.scalar(select(func.max(AccessPass.ends_at)).where(AccessPass.user_id == user_id))
    return _aware(end) if end and _aware(end) > _now() else None


def plans(db: Session, *, active_only: bool = True) -> list[PassPlan]:
    q = select(PassPlan).order_by(PassPlan.days)
    return list(db.scalars(q.where(PassPlan.active) if active_only else q))


def grant_pass(db: Session, user_id: int, plan: PassPlan, method: str, *, amount_paise: int = 0,
               order_id: int | None = None) -> AccessPass:
    """Add a pass. It starts now, or when the current one ends, so buying early never wastes days. Idempotent per
    order (the browser and the webhook can both report one payment). The caller commits."""
    if order_id is not None:
        existing = db.scalar(select(AccessPass).where(AccessPass.order_id == order_id))
        if existing is not None:
            return existing
    start = pass_ends_at(db, user_id) or _now()
    row = AccessPass(user_id=user_id, plan=plan.slug, starts_at=start, ends_at=start + timedelta(days=plan.days),
                     method=method, amount_paise=amount_paise, order_id=order_id)
    db.add(row)
    db.flush()
    return row


def open_passes(db: Session, user_id: int) -> list[AccessPass]:
    """The learner's passes that haven't ended: the one running now, then those waiting for their turn."""
    rows = db.scalars(select(AccessPass).where(AccessPass.user_id == user_id, AccessPass.ends_at > _now()))
    return sorted(rows, key=lambda r: _aware(r.starts_at))


def take_back_pass(db: Session, row: AccessPass) -> None:
    """End a pass now (a refund, or given by mistake). Passes waiting behind it move forward, so nobody loses days they
    paid for. The row stays: it's in the learner's purchases, and a late payment notice can't add the pass again. The
    caller commits."""
    now = _now()
    starts, ends = _aware(row.starts_at), _aware(row.ends_at)
    gap = ends - max(starts, now)
    for later in open_passes(db, row.user_id):
        if later.id != row.id and _aware(later.starts_at) >= ends:
            later.starts_at, later.ends_at = _aware(later.starts_at) - gap, _aware(later.ends_at) - gap
    row.starts_at, row.ends_at = min(starts, now), now
    db.flush()


def grant(db: Session, user_id: int, topic_slug: str, method: str, *, amount_paise: int = 0, xp_spent: int = 0,
          order_id: int | None = None) -> CourseUnlock:
    """Unlock a course for a learner (and enroll them). Idempotent; the caller commits."""
    row = db.scalar(select(CourseUnlock).where(CourseUnlock.user_id == user_id, CourseUnlock.topic_slug == topic_slug))
    if row is None:
        row = CourseUnlock(user_id=user_id, topic_slug=topic_slug, method=method, amount_paise=amount_paise,
                           xp_spent=xp_spent, order_id=order_id)
        db.add(row)
    if not db.scalar(select(Enrollment.id).where(Enrollment.user_id == user_id, Enrollment.topic_slug == topic_slug)):
        db.add(Enrollment(user_id=user_id, topic_slug=topic_slug))
    db.flush()
    return row


def lock_user(db: Session, user: User) -> None:
    """Serialise one learner's unlocks (Postgres row lock), so two at once can't spend the same XP twice."""
    db.execute(select(User.id).where(User.id == user.id).with_for_update())


# ---------------------------------------------------------------- XP
def xp_earned(db: Session, user: User) -> int:
    from .progress import all_progress  # (progress imports this module)
    return sum(p["xp"] for p in all_progress(db, user).values())


def xp_ledger(db: Session, user: User) -> tuple[int, int]:
    """(XP used on course unlocks and project hints, XP given for referrals) in one query: the dashboard counts them."""
    unlocks = select(func.coalesce(func.sum(CourseUnlock.xp_spent), 0)).where(CourseUnlock.user_id == user.id).scalar_subquery()
    hints = select(func.coalesce(func.sum(ProjectHint.xp_spent), 0)).where(ProjectHint.user_id == user.id).scalar_subquery()
    bonus = select(func.coalesce(func.sum(ReferralReward.xp), 0)).where(ReferralReward.referrer_id == user.id).scalar_subquery()
    spent, given = db.execute(select(unlocks + hints, bonus)).one()
    return int(spent or 0), int(given or 0)


def xp_spent(db: Session, user: User) -> int:
    """XP used on course unlocks and on project hints."""
    return xp_ledger(db, user)[0]


def xp_balance(db: Session, user: User) -> int:
    """Spendable XP: earned here (imported XP doesn't count) plus referral rewards, minus what unlocks and hints used.
    Referral XP can be spent but doesn't raise your level."""
    spent, bonus = xp_ledger(db, user)
    return max(0, xp_earned(db, user) - (user.xp_imported or 0) + bonus - spent)


# ---------------------------------------------------------------- coupons
CODE_RE = re.compile(r"^[A-Z0-9][A-Z0-9_-]{3,19}$")


def normalize_code(code: str) -> str:
    return (code or "").strip().upper()


def coupon_uses(db: Session, coupon_id: int) -> int:
    return db.scalar(select(func.count()).select_from(CouponRedemption).where(CouponRedemption.coupon_id == coupon_id)) or 0


def find_coupon(db: Session, user: User, code: str, topic_slug: str, *, lock: bool = False) -> Coupon:
    """The coupon if this learner can use it on this course now; otherwise a 400 that says why."""
    from . import signed_codes

    bad = lambda msg: HTTPException(status.HTTP_400_BAD_REQUEST, msg)  # noqa: E731
    if signed_codes.looks_signed(code):            # made on another copy: becomes a one-use local coupon "P-…"
        try:
            signed = signed_codes.read(code)
            course = signed_codes.check(db, signed, user.email, topic_slug)
        except signed_codes.CodeError as exc:
            raise bad(str(exc)) from None
        signed_codes.local_coupon(db, signed, course)
        name = signed.local_code
    else:
        name = normalize_code(code)
        if name.startswith(signed_codes.LOCAL_PREFIX):   # only with the full signed code, so its checks run
            raise bad("This coupon code isn't valid.")
    q = select(Coupon).where(Coupon.code == name)
    coupon = db.scalar(q.with_for_update() if lock else q)
    if coupon is None or not coupon.active:
        raise bad("This coupon code isn't valid.")
    if coupon.valid_until is not None:
        until = coupon.valid_until if coupon.valid_until.tzinfo else coupon.valid_until.replace(tzinfo=UTC)
        if until < datetime.now(UTC):
            raise bad("This coupon has expired.")
    if coupon.topic_slug and coupon.topic_slug != topic_slug:
        other = registry.topic(coupon.topic_slug)
        raise bad(f"This coupon is for {other.title if other else 'another course'}, not this one.")
    if db.scalar(select(CouponRedemption.id).where(CouponRedemption.coupon_id == coupon.id,
                                                   CouponRedemption.user_id == user.id)):
        raise bad("You've already used this coupon.")
    if coupon.max_uses is not None and coupon_uses(db, coupon.id) >= coupon.max_uses:
        raise bad("This coupon has been used up.")
    return coupon


def featured_offers(db: Session, user: User) -> list[Coupon]:
    """Featured coupons this learner can still use somewhere: live, not expired, not used up, not used by them."""
    if not paid_courses(db):
        return []
    now = datetime.now(UTC)
    used = set(db.scalars(select(CouponRedemption.coupon_id).where(CouponRedemption.user_id == user.id)))
    out = []
    for c in db.scalars(select(Coupon).where(Coupon.featured.is_(True), Coupon.active.is_(True)).order_by(Coupon.created_at.desc())):
        until = c.valid_until and (c.valid_until if c.valid_until.tzinfo else c.valid_until.replace(tzinfo=UTC))
        if c.id in used or (until and until < now) or (c.topic_slug and registry.topic(c.topic_slug) is None):
            continue
        if c.max_uses is not None and coupon_uses(db, c.id) >= c.max_uses:
            continue
        out.append(c)
    return out


def discount_paise(coupon: Coupon, list_paise: int) -> int:
    """Whole rupees off (prices stay in whole rupees), never more than the price."""
    if coupon.percent_off:
        off = (list_paise * coupon.percent_off + 5_000) // 10_000 * 100     # half a rupee rounds in the learner's favour
    else:
        off = coupon.amount_off_paise or 0
    return max(0, min(list_paise, off))


def discount_xp(coupon: Coupon, xp_cost: int) -> int:
    """XP off an XP unlock. Percentage coupons count for XP too (rounded in the learner's favour); a flat rupee
    amount has no XP equivalent, so it takes nothing off."""
    if not coupon.percent_off or xp_cost <= 0:
        return 0
    return max(0, min(xp_cost, (xp_cost * coupon.percent_off + 99) // 100))


def redeem(db: Session, coupon_id: int, user_id: int, topic_slug: str) -> None:
    if not db.scalar(select(CouponRedemption.id).where(CouponRedemption.coupon_id == coupon_id,
                                                       CouponRedemption.user_id == user_id)):
        db.add(CouponRedemption(coupon_id=coupon_id, user_id=user_id, topic_slug=topic_slug))


def describe_coupon(c: Coupon) -> str:
    off = f"{c.percent_off}% off" if c.percent_off else f"{rupees(c.amount_off_paise or 0)} off"
    where = registry.topic(c.topic_slug).title if c.topic_slug and registry.topic(c.topic_slug) else "every course"
    return f"{off} {where}"
