"""Two-step sign-in codes (TOTP, RFC 6238): the 6-digit codes of Google Authenticator, 1Password, Authy and the like.
A code is good for its 30-second step and one step either side (clock drift), and only once."""

from __future__ import annotations

import base64
import hashlib
import hmac
import secrets
import struct
import time
from urllib.parse import quote

STEP = 30
DIGITS = 6


def new_secret() -> str:
    return base64.b32encode(secrets.token_bytes(20)).decode("ascii")


def _code(secret: str, step: int) -> str:
    key = base64.b32decode(secret.upper() + "=" * (-len(secret) % 8))
    digest = hmac.new(key, struct.pack(">Q", step), hashlib.sha1).digest()
    at = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[at:at + 4])[0] & 0x7FFFFFFF
    return str(value % 10**DIGITS).zfill(DIGITS)


def code_now(secret: str, at: float | None = None) -> str:
    return _code(secret, int((time.time() if at is None else at) // STEP))


def verify(secret: str, code: str, last_step: int = 0, at: float | None = None) -> int | None:
    """The time step `code` belongs to, or None (wrong, too old, or already used: not after `last_step`)."""
    code = "".join(ch for ch in str(code or "") if ch.isdigit())
    if len(code) != DIGITS or not secret:
        return None
    now = int((time.time() if at is None else at) // STEP)
    for step in (now - 1, now, now + 1):
        if step > last_step and hmac.compare_digest(_code(secret, step), code):
            return step
    return None


def uri(secret: str, account: str, issuer: str) -> str:
    """The otpauth:// link an authenticator app reads from the QR code."""
    label = quote(f"{issuer}:{account}")
    return f"otpauth://totp/{label}?secret={secret}&issuer={quote(issuer)}&digits={DIGITS}&period={STEP}"


# ---------------------------------------------------------------- recovery codes
RECOVERY_COUNT = 10
_RECOVERY_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"     # no 0/o, 1/l/i: easy to copy from paper


def _recovery_key(code: str) -> str:
    plain = "".join(ch for ch in str(code or "").lower() if ch.isalnum())
    return hashlib.sha256(f"skillforge-recovery:{plain}".encode()).hexdigest()


def new_recovery_codes() -> tuple[list[str], list[str]]:
    """RECOVERY_COUNT one-time codes ("abcde-fghjk", ~50 bits each) → (codes to show once, hashes to store)."""
    codes = ["".join(secrets.choice(_RECOVERY_ALPHABET) for _ in range(10)) for _ in range(RECOVERY_COUNT)]
    return [f"{c[:5]}-{c[5:]}" for c in codes], [_recovery_key(c) for c in codes]


def is_recovery_code(code: str) -> bool:
    """A recovery code rather than a 6-digit app code (it has letters)."""
    return any(ch.isalpha() for ch in str(code or ""))


def use_recovery_code(stored: list[str] | None, code: str) -> list[str] | None:
    """The stored hashes without `code`'s, or None if `code` isn't one of them (wrong or already used)."""
    key = _recovery_key(code)
    hashes = list(stored or [])
    match = next((h for h in hashes if hmac.compare_digest(h, key)), None)
    if match is None:
        return None
    hashes.remove(match)
    return hashes
