"""Unlocking courses: see the price (with a coupon), unlock with XP, pay with Razorpay, and your purchases.
The rules (prices, XP balance, coupons, module 1 free) are in app/pricing.py; Razorpay is in app/payments.py."""

import json
import logging
from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from .. import payments, pricing, referrals, signed_codes
from ..config import get_settings
from ..content.loader import registry
from ..db import get_db
from ..models import AccessPass, CourseUnlock, Enrollment, PassPlan, PaymentOrder, User
from ..ratelimit import limiter
from ..security import get_current_user, is_admin

router = APIRouter(prefix="/api", tags=["pricing"])
log = logging.getLogger("skillforge.shop")
DB = Annotated[Session, Depends(get_db)]
CurrentUser = Annotated[User, Depends(get_current_user)]


def _topic(slug: str):
    topic = registry.topic(slug)
    if topic is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Course not found")
    return topic


def _unlock_row(db: Session, user: User, slug: str) -> CourseUnlock | None:
    return db.scalar(select(CourseUnlock).where(CourseUnlock.user_id == user.id, CourseUnlock.topic_slug == slug))


def receipt_no(order: PaymentOrder) -> str:
    return f"SF-{order.created_at:%Y%m}-{order.id:05d}"


@router.get("/topics/{topic_slug}/access")
def course_access(topic_slug: str, db: DB, user: CurrentUser,
                  coupon: Annotated[str, Query(max_length=300)] = "") -> dict[str, Any]:
    """What unlocking this course costs you now: price, XP, your XP balance, and a coupon's effect."""
    topic = _topic(topic_slug)
    price = pricing.price_of(db, topic_slug)
    row = _unlock_row(db, user, topic_slug)
    admin = is_admin(user)                              # admins have every course open (no unlock needed)
    on_pass = row is None and not price.free and not admin and pricing.active_pass(db, user) is not None
    out: dict[str, Any] = {
        "slug": topic_slug, "title": topic.title, "preview_module": topic.modules[0].slug if topic.modules else None,
        "unlocked": row is not None or price.free or admin or on_pass,
        "method": row.method if row else ("free" if price.free else "admin" if admin else "pass" if on_pass else None),
        "free": price.free, "price_paise": price.price_paise, "xp_cost": price.xp_cost,
        "xp_balance": pricing.xp_balance(db, user), "payments_enabled": payments.enabled(),
        "coupon": None, "final_paise": price.price_paise, "final_xp": price.xp_cost, "referral": None,
        "pass": _pass_teaser(db),
    }
    ref = referrals.discount_percent(db, user)
    if ref and not coupon.strip() and not price.free:
        off = referrals.discount_paise(ref, price.price_paise)
        out["referral"] = {"percent_off": ref, "discount_paise": off}
        out["final_paise"] = price.price_paise - off
    if coupon.strip():
        limiter.hit(f"coupon-check:{user.id}", 30, 600, "You've tried 30 coupon codes in 10 minutes")
        try:
            c = pricing.find_coupon(db, user, coupon, topic_slug)
            off = pricing.discount_paise(c, price.price_paise)
            off_xp = pricing.discount_xp(c, price.xp_cost)
            shown = signed_codes.canonical(coupon) if signed_codes.looks_signed(coupon) else c.code
            out["coupon"] = {"code": shown, "valid": True, "signed": shown != c.code, "discount_paise": off, "discount_xp": off_xp,
                             "message": pricing.describe_coupon(c)}
            out["final_paise"] = price.price_paise - off
            out["final_xp"] = price.xp_cost - off_xp
        except HTTPException as exc:
            shown = signed_codes.canonical(coupon) if signed_codes.looks_signed(coupon) else pricing.normalize_code(coupon)
            out["coupon"] = {"code": shown, "valid": False, "signed": signed_codes.looks_signed(coupon), "discount_paise": 0, "discount_xp": 0,
                             "message": exc.detail}
    return out


class CheckoutIn(BaseModel):
    coupon: str = Field(default="", max_length=300)


@router.post("/topics/{topic_slug}/unlock/xp")
def unlock_with_xp(topic_slug: str, db: DB, user: CurrentUser, body: CheckoutIn | None = None) -> dict[str, Any]:
    """Spend XP on a course. A percentage coupon takes the same share off the XP; at 100% nothing is spent."""
    topic = _topic(topic_slug)
    pricing.lock_user(db, user)
    price = pricing.price_of(db, topic_slug)
    if price.free or is_admin(user) or _unlock_row(db, user, topic_slug):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{topic.title} is already open to you.")
    if not price.xp_cost:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{topic.title} can't be unlocked with XP.")
    code = body.coupon.strip() if body else ""
    coupon = pricing.find_coupon(db, user, code, topic_slug, lock=True) if code else None
    cost = price.xp_cost - (pricing.discount_xp(coupon, price.xp_cost) if coupon else 0)
    balance = pricing.xp_balance(db, user)
    if balance < cost:
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            f"You need {cost - balance:,} more XP to unlock {topic.title} "
                            f"(you have {balance:,} of {cost:,}).")
    method = "coupon" if cost <= 0 else "xp"
    pricing.grant(db, user.id, topic_slug, method, xp_spent=max(cost, 0))
    if coupon:
        pricing.redeem(db, coupon.id, user.id, topic_slug)
    db.commit()
    return {"slug": topic_slug, "unlocked": True, "method": method, "xp_spent": max(cost, 0), "xp_balance": balance - max(cost, 0)}


@router.post("/topics/{topic_slug}/checkout")
def checkout(topic_slug: str, body: CheckoutIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Start paying for a course. A coupon that covers the whole price unlocks it straight away; otherwise this
    returns a Razorpay order for the browser's Checkout."""
    topic = _topic(topic_slug)
    limiter.hit(f"checkout:{user.id}", 20, 3600, "You've started 20 payments in the last hour")
    pricing.lock_user(db, user)
    price = pricing.price_of(db, topic_slug)
    if price.free or is_admin(user) or _unlock_row(db, user, topic_slug):
        raise HTTPException(status.HTTP_409_CONFLICT, f"{topic.title} is already open to you.")
    coupon = pricing.find_coupon(db, user, body.coupon, topic_slug, lock=True) if body.coupon.strip() else None
    ref = 0 if coupon else referrals.discount_percent(db, user)       # a coupon replaces the friend's discount
    off = pricing.discount_paise(coupon, price.price_paise) if coupon else referrals.discount_paise(ref, price.price_paise)
    amount = price.price_paise - off
    if amount <= 0:                                       # a 100% coupon: no payment needed
        pricing.grant(db, user.id, topic_slug, "coupon")
        pricing.redeem(db, coupon.id, user.id, topic_slug)
        db.commit()
        return {"unlocked": True, "method": "coupon"}
    receipt = f"sf-{user.id}-{int(datetime.now(UTC).timestamp())}"
    order_id = payments.create_order(amount, receipt, {"course": topic_slug, "user_id": str(user.id)})
    order = PaymentOrder(user_id=user.id, email=user.email, topic_slug=topic_slug, list_price_paise=price.price_paise,
                         discount_paise=off, amount_paise=amount, coupon_id=coupon.id if coupon else None,
                         razorpay_order_id=order_id, referral=bool(ref))
    db.add(order)
    db.commit()
    return {
        "unlocked": False,
        "order": {
            "key": get_settings().razorpay_key_id, "order_id": order_id, "amount": amount, "currency": "INR",
            "name": "SkillForge", "description": f"{topic.title} — full course",
            "prefill": {"name": user.name, "email": user.email},
        },
    }


def complete_order(db: Session, order: PaymentOrder, payment_id: str) -> None:
    """Mark a Razorpay order paid and unlock its course (or start its pass), then reward a referral.
    Safe to call twice (browser + webhook)."""
    if order.status != "paid":
        order.status, order.paid_at, order.razorpay_payment_id = "paid", datetime.now(UTC), payment_id
    if order.user_id is not None:
        if order.kind == "pass":
            plan = db.get(PassPlan, order.topic_slug.removeprefix("pass:"))
            if plan is not None:
                pricing.grant_pass(db, order.user_id, plan, "paid", amount_paise=order.amount_paise, order_id=order.id)
            else:
                log.error("Paid pass order %s names an unknown plan %s", order.id, order.topic_slug)
        else:
            pricing.grant(db, order.user_id, order.topic_slug, "paid", amount_paise=order.amount_paise, order_id=order.id)
        if order.coupon_id:
            pricing.redeem(db, order.coupon_id, order.user_id, order.topic_slug)
        referrals.reward(db, order)
    db.commit()


def order_title(order: PaymentOrder) -> str:
    if order.kind == "pass":
        return f"All-access pass · {order.topic_slug.removeprefix('pass:').replace('month', 'Monthly').replace('year', 'Yearly')}"
    topic = registry.topic(order.topic_slug)
    return topic.title if topic else order.topic_slug


# ---------------------------------------------------------------- all-access pass
def _pass_teaser(db: Session) -> dict[str, Any] | None:
    """The cheapest pass on sale, for the unlock dialog's "or get every course" line."""
    on_sale = pricing.plans(db)
    if not on_sale:
        return None
    cheapest = min(on_sale, key=lambda p: p.price_paise)
    return {"slug": cheapest.slug, "title": cheapest.title, "days": cheapest.days, "price_paise": cheapest.price_paise,
            "courses": len(registry.topics)}


def _pass_out(row: AccessPass | None, ends_at: datetime | None) -> dict[str, Any] | None:
    if row is None or ends_at is None:
        return None
    left = max(0, (ends_at - datetime.now(UTC)).days)
    return {"plan": row.plan, "since": pricing._aware(row.starts_at).isoformat(), "ends_at": ends_at.isoformat(), "days_left": left}


@router.get("/pass")
def pass_info(db: DB, user: CurrentUser) -> dict[str, Any]:
    """The all-access pass page: plans on sale (with the friend's discount if you have one) and your pass."""
    ref = referrals.discount_percent(db, user)
    ends = pricing.pass_ends_at(db, user.id)
    current = pricing.active_pass(db, user)
    paid = pricing.paid_courses(db)
    plans = []
    for p in pricing.plans(db) if paid else []:
        off = referrals.discount_paise(ref, p.price_paise)
        plans.append({"slug": p.slug, "title": p.title, "days": p.days, "price_paise": p.price_paise,
                      "final_paise": p.price_paise - off, "per_month_paise": round(p.price_paise * 30 / p.days)})
    return {"plans": plans, "all_free": not paid, "courses": len(registry.topics), "referral_percent_off": ref, "is_admin": is_admin(user),
            "payments_enabled": payments.enabled(), "current": _pass_out(current, ends)}


class PassCheckoutIn(BaseModel):
    plan: str = Field(max_length=16)


@router.post("/pass/checkout")
def pass_checkout(body: PassCheckoutIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Start paying for an all-access pass. Buying while one is active adds the days after it."""
    limiter.hit(f"checkout:{user.id}", 20, 3600, "You've started 20 payments in the last hour")
    if not pricing.paid_courses(db):
        raise HTTPException(status.HTTP_409_CONFLICT, "Every course is free right now — you don't need a pass.")
    plan = db.get(PassPlan, body.plan)
    if plan is None or not plan.active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That pass isn't on sale.")
    pricing.lock_user(db, user)
    ref = referrals.discount_percent(db, user)
    off = referrals.discount_paise(ref, plan.price_paise)
    amount = plan.price_paise - off
    receipt = f"sf-{user.id}-{int(datetime.now(UTC).timestamp())}"
    order_id = payments.create_order(amount, receipt, {"pass": plan.slug, "user_id": str(user.id)})
    order = PaymentOrder(user_id=user.id, email=user.email, topic_slug=f"pass:{plan.slug}", kind="pass",
                         list_price_paise=plan.price_paise, discount_paise=off, amount_paise=amount,
                         razorpay_order_id=order_id, referral=bool(ref))
    db.add(order)
    db.commit()
    return {
        "unlocked": False,
        "order": {
            "key": get_settings().razorpay_key_id, "order_id": order_id, "amount": amount, "currency": "INR",
            "name": "SkillForge", "description": f"All-access pass — {plan.days} days, every course",
            "prefill": {"name": user.name, "email": user.email},
        },
    }


@router.get("/me/referrals")
def my_referrals(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Account → Invite friends."""
    return referrals.summary(db, user)


class VerifyIn(BaseModel):
    razorpay_order_id: str = Field(max_length=64)
    razorpay_payment_id: str = Field(max_length=64)
    razorpay_signature: str = Field(max_length=256)


@router.post("/payments/verify")
def verify_payment(body: VerifyIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Razorpay Checkout says the payment went through — check its signature, then unlock."""
    order = db.scalar(select(PaymentOrder).where(PaymentOrder.razorpay_order_id == body.razorpay_order_id,
                                                 PaymentOrder.user_id == user.id))
    if order is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "We couldn't find that payment.")
    if not payments.payment_signature_ok(body.razorpay_order_id, body.razorpay_payment_id, body.razorpay_signature):
        log.warning("Bad Razorpay signature for order %s (user %s)", order.id, user.id)
        raise HTTPException(status.HTTP_400_BAD_REQUEST,
                            "We couldn't verify this payment. If money left your account, it will be matched "
                            "automatically within a few minutes — or contact us with your payment ID.")
    complete_order(db, order, body.razorpay_payment_id)
    return {"unlocked": True, "slug": order.topic_slug, "kind": order.kind, "title": order_title(order),
            "receipt": receipt_no(order)}


@router.post("/payments/razorpay/webhook", include_in_schema=False)
async def razorpay_webhook(request: Request, db: DB) -> dict[str, Any]:
    """Razorpay calls this when a payment is captured — unlocks the course even if the browser closed first."""
    body = await request.body()
    if not payments.webhook_signature_ok(body, request.headers.get("X-Razorpay-Signature", "")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bad signature")
    try:
        event = json.loads(body)
        payload = event.get("payload", {})
        payment = (payload.get("payment") or {}).get("entity") or {}
        order_id = ((payload.get("order") or {}).get("entity") or {}).get("id") or payment.get("order_id")
    except (ValueError, AttributeError):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Bad payload") from None
    if event.get("event") not in ("order.paid", "payment.captured") or not order_id:
        return {"ok": True, "ignored": True}
    order = db.scalar(select(PaymentOrder).where(PaymentOrder.razorpay_order_id == order_id))
    if order is None:
        log.warning("Webhook for unknown Razorpay order %s", order_id)
        return {"ok": True, "ignored": True}
    if payment.get("amount") is not None and int(payment["amount"]) != order.amount_paise:
        log.error("Webhook amount %s doesn't match order %s (%s)", payment.get("amount"), order.id, order.amount_paise)
        return {"ok": True, "ignored": True}
    complete_order(db, order, payment.get("id") or order.razorpay_payment_id or "")
    return {"ok": True}


@router.get("/me/offers")
def my_offers(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Offers to show the learner (featured coupons they can still use) and the course their XP is closest to
    unlocking — enrolled courses first."""
    prices = pricing.all_prices(db)
    unlocked = pricing.unlocked_topics(db, user, prices)
    offers = []
    for c in pricing.featured_offers(db, user):
        offers.append({"code": c.code, "label": pricing.describe_coupon(c), "topic_slug": c.topic_slug,
                       "percent_off": c.percent_off, "amount_off_paise": c.amount_off_paise,
                       "valid_until": c.valid_until.isoformat() if c.valid_until else None})
    balance = pricing.xp_balance(db, user)
    enrolled = set(db.scalars(select(Enrollment.topic_slug).where(Enrollment.user_id == user.id)))
    order = {slug: i for i, slug in enumerate(registry.topics)}
    candidates = [(slug, p) for slug, p in prices.items() if slug not in unlocked and p.xp_cost > 0]
    candidates.sort(key=lambda sp: (sp[0] not in enrolled, max(0, sp[1].xp_cost - balance), order[sp[0]]))
    nxt = None
    if candidates:
        slug, p = candidates[0]
        nxt = {"slug": slug, "title": registry.topic(slug).title, "xp_cost": p.xp_cost, "xp_needed": max(0, p.xp_cost - balance),
               "enrolled": slug in enrolled, "price_paise": p.price_paise}
    affordable = sum(1 for _, p in candidates if p.xp_cost <= balance)
    return {"offers": offers, "xp_balance": balance, "next_xp_unlock": nxt, "xp_affordable": affordable}


@router.get("/me/purchases")
def my_purchases(db: DB, user: CurrentUser) -> list[dict[str, Any]]:
    """Every course you've unlocked and how — with receipts for the ones you paid for."""
    rows = db.execute(
        select(CourseUnlock, PaymentOrder).outerjoin(PaymentOrder, PaymentOrder.id == CourseUnlock.order_id)
        .where(CourseUnlock.user_id == user.id).order_by(CourseUnlock.created_at.desc())
    ).all()
    out = []
    for u, o in rows:
        topic = registry.topic(u.topic_slug)
        out.append({
            "slug": u.topic_slug, "title": topic.title if topic else u.topic_slug, "method": u.method,
            "method_label": pricing.METHOD_LABEL.get(u.method, u.method), "at": u.created_at.isoformat(),
            "amount_paise": u.amount_paise, "xp_spent": u.xp_spent,
            "receipt": receipt_no(o) if o else None, "payment_id": o.razorpay_payment_id if o else None,
            "list_price_paise": o.list_price_paise if o else None, "discount_paise": o.discount_paise if o else None,
        })
    passes = db.execute(select(AccessPass, PaymentOrder).outerjoin(PaymentOrder, PaymentOrder.id == AccessPass.order_id)
                        .where(AccessPass.user_id == user.id)).all()
    for a, o in passes:
        out.append({
            "slug": f"pass:{a.plan}", "kind": "pass",
            "title": f"All-access pass · {'Monthly' if a.plan == 'month' else 'Yearly' if a.plan == 'year' else a.plan}",
            "method": a.method, "method_label": pricing.METHOD_LABEL.get(a.method, a.method), "at": a.created_at.isoformat(),
            "amount_paise": a.amount_paise, "xp_spent": 0, "ends_at": pricing._aware(a.ends_at).isoformat(),
            "receipt": receipt_no(o) if o else None, "payment_id": o.razorpay_payment_id if o else None,
            "list_price_paise": o.list_price_paise if o else None, "discount_paise": o.discount_paise if o else None,
        })
    out.sort(key=lambda r: r["at"], reverse=True)
    return out
