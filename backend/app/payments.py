"""Razorpay (UPI, cards, netbanking, wallets): create an order on the server, let Razorpay Checkout take the
payment in the browser, then check Razorpay's signature before unlocking anything. A webhook does the same check
in case the browser closes before it reports back.

Set RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET (and RAZORPAY_WEBHOOK_SECRET for the webhook). Test keys (rzp_test_…)
take test payments only. Without keys, paying is switched off — XP and coupons still work.
"""

from __future__ import annotations

import hashlib
import hmac
import logging

import httpx
from fastapi import HTTPException, status

from .config import get_settings

log = logging.getLogger("skillforge.payments")
ORDERS_URL = "https://api.razorpay.com/v1/orders"


def enabled() -> bool:
    s = get_settings()
    return bool(s.razorpay_key_id and s.razorpay_key_secret)


def create_order(amount_paise: int, receipt: str, notes: dict[str, str]) -> str:
    """A Razorpay order for this amount (INR) → its id."""
    s = get_settings()
    if not enabled():
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE,
                            "Online payment isn't set up on this server yet. You can still unlock courses with XP "
                            "or a coupon.")
    try:
        r = httpx.post(ORDERS_URL, auth=(s.razorpay_key_id, s.razorpay_key_secret), timeout=15,
                       json={"amount": amount_paise, "currency": "INR", "receipt": receipt, "notes": notes})
        r.raise_for_status()
        return r.json()["id"]
    except (httpx.HTTPError, KeyError, ValueError) as exc:
        log.error("Razorpay order failed: %s", exc)
        raise HTTPException(status.HTTP_502_BAD_GATEWAY,
                            "Couldn't reach the payment service. Nothing was charged — please try again.") from None


def _sign(secret: str, message: bytes) -> str:
    return hmac.new(secret.encode(), message, hashlib.sha256).hexdigest()


def payment_signature_ok(order_id: str, payment_id: str, signature: str) -> bool:
    secret = get_settings().razorpay_key_secret
    if not secret or not signature:
        return False
    return hmac.compare_digest(_sign(secret, f"{order_id}|{payment_id}".encode()), signature)


def webhook_signature_ok(body: bytes, signature: str) -> bool:
    secret = get_settings().razorpay_webhook_secret
    if not secret or not signature:
        return False
    return hmac.compare_digest(_sign(secret, body), signature)
