"""Referral codes: every learner has one (made the first time they look). A friend who signs up with it gets
REFERRAL_PERCENT_OFF off their first payment (a course or a pass); once that payment goes through, the learner who
invited them gets REFERRAL_XP spendable XP. One reward per friend; nobody can refer themselves. Coupons and the
referral discount don't stack: a coupon, when given, replaces it.
"""
from __future__ import annotations

import re
import secrets
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from . import pricing
from .config import get_settings
from .models import PaymentOrder, ReferralReward, User

ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"        # no 0/O, 1/I: codes get read aloud and typed
CODE_RE = re.compile(r"^[A-Z0-9]{4,16}$")


def enabled() -> bool:
    return get_settings().referrals


def normalize(code: str) -> str:
    return re.sub(r"[^A-Za-z0-9]", "", code or "").upper()[:16]


def code_for(db: Session, user: User) -> str:
    """The learner's code, made on first use: up to 6 letters of their first name and 4 random characters."""
    if user.referral_code:
        return user.referral_code
    stem = re.sub(r"[^A-Z]", "", (user.name or "").split()[0].upper() if (user.name or "").split() else "")[:6] or "SF"
    for _ in range(20):
        code = stem + "".join(secrets.choice(ALPHABET) for _ in range(4))
        if not db.scalar(select(User.id).where(User.referral_code == code)):
            user.referral_code = code
            db.commit()
            return code
    raise RuntimeError("couldn't make a unique referral code")


def referrer_for(db: Session, code: str) -> User | None:
    code = normalize(code)
    if not enabled() or not CODE_RE.match(code):
        return None
    return db.scalar(select(User).where(User.referral_code == code))


def has_paid(db: Session, user_id: int) -> bool:
    return bool(db.scalar(select(PaymentOrder.id).where(PaymentOrder.user_id == user_id, PaymentOrder.status == "paid",
                                                        PaymentOrder.amount_paise > 0).limit(1)))


def discount_percent(db: Session, user: User) -> int:
    """The friend's discount this learner can use now: only with a referral, before their first payment."""
    s = get_settings()
    if not s.referrals or not user.referred_by_id or s.referral_percent_off <= 0 or not pricing.paid_courses(db) or has_paid(db, user.id):
        return 0
    return min(90, s.referral_percent_off)


def discount_paise(percent: int, list_paise: int) -> int:
    """Rounded to whole rupees, like coupons."""
    return min(list_paise, (list_paise * percent + 5000) // 10000 * 100) if percent else 0


def reward(db: Session, order: PaymentOrder) -> ReferralReward | None:
    """After a friend's first paid order: give the learner who invited them their XP. Idempotent; the caller commits."""
    s = get_settings()
    if order.user_id is None or order.amount_paise <= 0 or s.referral_xp <= 0:
        return None
    friend = db.get(User, order.user_id)
    if friend is None or not friend.referred_by_id or friend.referred_by_id == friend.id:
        return None
    if db.scalar(select(ReferralReward.id).where(ReferralReward.friend_id == friend.id)):
        return None
    if db.get(User, friend.referred_by_id) is None:
        return None
    row = ReferralReward(referrer_id=friend.referred_by_id, friend_id=friend.id, order_id=order.id, xp=s.referral_xp)
    db.add(row)
    db.flush()
    return row


def summary(db: Session, user: User) -> dict[str, Any]:
    """Account → Invite friends: your code, how many joined with it, how many bought, the XP you got."""
    s = get_settings()
    on = s.referrals and pricing.paid_courses(db)         # nothing to discount while courses are free
    joined = db.scalar(select(func.count()).select_from(User).where(User.referred_by_id == user.id)) or 0
    rewards = db.execute(select(func.count(), func.coalesce(func.sum(ReferralReward.xp), 0))
                         .where(ReferralReward.referrer_id == user.id)).one()
    return {
        "enabled": on,
        "code": code_for(db, user) if on else None,
        "link": f"{s.public_url.rstrip('/')}/login?ref={user.referral_code}" if on and user.referral_code else None,
        "percent_off": s.referral_percent_off, "xp_each": s.referral_xp,
        "joined": joined, "bought": int(rewards[0] or 0), "xp_earned": int(rewards[1] or 0),
        "my_discount": discount_percent(db, user),
    }
