"""Admin → Sales: revenue over time, what sells, how many learners pay, coupons, passes and referrals.
All money is paid Razorpay orders (payment_orders, status "paid"); amounts in paise."""
from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .content.loader import registry
from .models import AccessPass, Coupon, CourseUnlock, Enrollment, PaymentOrder, ReferralReward, User

PAID = PaymentOrder.status == "paid"


def _day(dt: datetime) -> date:
    return (dt if dt.tzinfo else dt.replace(tzinfo=UTC)).astimezone(UTC).date()


def sales(db: Session, days: int = 30, now: datetime | None = None) -> dict[str, Any]:
    now = now or datetime.now(UTC)
    since, before = now - timedelta(days=days), now - timedelta(days=2 * days)
    orders = db.scalars(select(PaymentOrder).where(PAID, PaymentOrder.paid_at >= before)).all()
    cur = [o for o in orders if o.paid_at and _aware(o.paid_at) >= since]
    prev = [o for o in orders if o.paid_at and before <= _aware(o.paid_at) < since]
    revenue, prev_revenue = sum(o.amount_paise for o in cur), sum(o.amount_paise for o in prev)

    # one bar per day (UTC), oldest first, zeros included
    per_day: dict[date, list[int]] = {}
    for o in cur:
        d = per_day.setdefault(_day(o.paid_at), [0, 0])
        d[0] += o.amount_paise
        d[1] += 1
    start = _day(since) + timedelta(days=1)
    series = [{"date": (start + timedelta(days=i)).isoformat(), "paise": per_day.get(start + timedelta(days=i), [0, 0])[0],
               "orders": per_day.get(start + timedelta(days=i), [0, 0])[1]} for i in range(days)]

    by_product: dict[str, dict[str, Any]] = {}
    for o in cur:
        key = o.topic_slug
        row = by_product.setdefault(key, {"key": key, "kind": o.kind, "orders": 0, "paise": 0, "discount_paise": 0})
        row["orders"] += 1
        row["paise"] += o.amount_paise
        row["discount_paise"] += o.discount_paise
    for row in by_product.values():
        if row["kind"] == "pass":
            plan = row["key"].removeprefix("pass:")
            row["title"] = f"All-access pass · {'Monthly' if plan == 'month' else 'Yearly' if plan == 'year' else plan}"
        else:
            t = registry.topic(row["key"])
            row["title"] = t.title if t else row["key"]
    products = sorted(by_product.values(), key=lambda r: -r["paise"])

    # conversion: of the learners enrolled in a course, how many paid for it (all time)
    enrolled = dict(db.execute(select(Enrollment.topic_slug, func.count(func.distinct(Enrollment.user_id)))
                               .group_by(Enrollment.topic_slug)).all())
    paid_unlocks = dict(db.execute(select(CourseUnlock.topic_slug, func.count()).where(CourseUnlock.method == "paid")
                                   .group_by(CourseUnlock.topic_slug)).all())
    conversion = sorted(({"slug": s, "title": registry.topic(s).title if registry.topic(s) else s, "enrolled": n,
                          "paid": int(paid_unlocks.get(s, 0)), "pct": round(100 * int(paid_unlocks.get(s, 0)) / n) if n else 0}
                         for s, n in enrolled.items()), key=lambda r: -r["enrolled"])
    learners = db.scalar(select(func.count(func.distinct(Enrollment.user_id)))) or 0
    payers = db.scalar(select(func.count(func.distinct(PaymentOrder.user_id))).where(PAID, PaymentOrder.user_id.is_not(None))) or 0

    coupons = [{"code": code, "uses": n, "discount_paise": int(off or 0), "paise": int(paid or 0)}
               for code, n, off, paid in db.execute(
                   select(Coupon.code, func.count(), func.sum(PaymentOrder.discount_paise), func.sum(PaymentOrder.amount_paise))
                   .join(Coupon, Coupon.id == PaymentOrder.coupon_id).where(PAID, PaymentOrder.paid_at >= since)
                   .group_by(Coupon.code).order_by(func.count().desc()))]

    referred = db.scalar(select(func.count()).select_from(User).where(User.referred_by_id.is_not(None))) or 0
    rewards = db.execute(select(func.count(), func.coalesce(func.sum(ReferralReward.xp), 0))).one()
    ref_orders = [o for o in cur if o.referral]
    passes_active = db.scalar(select(func.count(func.distinct(AccessPass.user_id))).where(
        AccessPass.starts_at <= now, AccessPass.ends_at > now)) or 0
    all_time = db.scalar(select(func.coalesce(func.sum(PaymentOrder.amount_paise), 0)).where(PAID)) or 0
    return {
        "days": days,
        "revenue_paise": revenue, "prev_revenue_paise": prev_revenue,
        "change_pct": round(100 * (revenue - prev_revenue) / prev_revenue) if prev_revenue else None,
        "orders": len(cur), "prev_orders": len(prev),
        "average_paise": round(revenue / len(cur)) if cur else 0,
        "discount_paise": sum(o.discount_paise for o in cur),
        "all_time_paise": int(all_time),
        "series": series, "products": products, "conversion": conversion,
        "learners": learners, "payers": payers, "payer_pct": round(100 * payers / learners) if learners else 0,
        "coupons": coupons,
        "referrals": {"signed_up": referred, "bought": int(rewards[0] or 0), "xp_given": int(rewards[1] or 0),
                      "orders": len(ref_orders), "paise": sum(o.amount_paise for o in ref_orders)},
        "passes_active": passes_active,
    }


def _aware(dt: datetime) -> datetime:
    return dt if dt.tzinfo else dt.replace(tzinfo=UTC)
