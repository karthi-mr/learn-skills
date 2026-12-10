"""Signed unlock codes: free-course codes made on one copy of SkillForge that work on another copy (a separate server
with its own database), with no connection between them.

The copy that makes codes holds an Ed25519 *private* key (COUPON_SIGNING_KEY in .env, never in the image). Every copy
built from the image carries the matching *public* key (app/coupon_public_key.txt) and checks a code's signature with
it, so nobody can make or change a code without the private key.

A code unlocks one course (or every course) for free, until a last day, and is tied to ONE of:
  - an install ID: one copy of SkillForge (Admin → Status shows it); one learner on that copy can use it, or
  - an email: the account with that email, on any copy.

When a learner applies a valid code, it becomes an ordinary one-use 100% coupon in that copy's database (code
"P-…", visible and switchable off in Admin → Overview → Coupons), so the normal unlock flow, the redemption record and the
"used up" rule all apply. The full signed code is needed each time: the short "P-…" name alone isn't accepted.

Limits (by design): a copy's owner controls it and can always give courses away or change the code; a code can't be
taken back once sent (keep the last day short); it can't count uses across copies.

Code layout (bytes, before base32): version 1 | id 5 | kind 1 | bound-to 6 | last day 2 | course 4 | signature 64.
"""

from __future__ import annotations

import base64
import hashlib
import secrets
import struct
from dataclasses import dataclass
from datetime import UTC, date, datetime, time, timedelta
from functools import lru_cache
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey, Ed25519PublicKey
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .content.loader import registry

PREFIX = "SF1"
VERSION = 1
KIND_INSTALL, KIND_EMAIL = 1, 2
EPOCH = date(2020, 1, 1)
PUBLIC_KEY_FILE = Path(__file__).parent / "coupon_public_key.txt"
CANCELLED_FILE = Path(__file__).parent / "cancelled_codes.txt"     # baked into the image: refused on every copy
_BODY = struct.Struct(">B5sB6sH4s")        # 19 bytes
SIG_LEN = 64
LOCAL_PREFIX = "P-"                        # the local coupon a signed code becomes


class CodeError(ValueError):
    """A code that can't be used; the message is fit for the learner."""


@dataclass(frozen=True)
class Code:
    id: str                 # 8 base32 characters, unique per code
    kind: int
    bound: bytes            # 6 bytes: the install ID, or a hash of the email
    last_day: date
    course_tag: bytes       # 4 bytes: hash of the course slug; zeros = every course

    @property
    def local_code(self) -> str:
        return LOCAL_PREFIX + self.id


# ---------------------------------------------------------------- keys
def _b64(raw: bytes) -> str:
    return base64.b64encode(raw).decode()


def new_key_pair() -> tuple[str, str]:
    """(private, public), both base64 of the raw 32-byte keys."""
    key = Ed25519PrivateKey.generate()
    from cryptography.hazmat.primitives import serialization as s
    private = key.private_bytes(s.Encoding.Raw, s.PrivateFormat.Raw, s.NoEncryption())
    public = key.public_key().public_bytes(s.Encoding.Raw, s.PublicFormat.Raw)
    return _b64(private), _b64(public)


@lru_cache
def _public_key_text() -> str:
    try:
        return PUBLIC_KEY_FILE.read_text().strip()
    except OSError:
        return ""


def public_key() -> Ed25519PublicKey | None:
    text = _public_key_text()
    if not text:
        return None
    try:
        return Ed25519PublicKey.from_public_bytes(base64.b64decode(text))
    except ValueError:
        return None


def private_key() -> Ed25519PrivateKey | None:
    text = get_settings().coupon_signing_key
    if not text:
        return None
    try:
        return Ed25519PrivateKey.from_private_bytes(base64.b64decode(text.strip()))
    except ValueError:
        return None


def signing_state() -> dict:
    """What Admin pages show: can this copy check codes, and can it make them."""
    from cryptography.hazmat.primitives import serialization as s
    pub, priv = public_key(), private_key()
    matches = None
    if pub and priv:
        raw = lambda k: k.public_bytes(s.Encoding.Raw, s.PublicFormat.Raw)  # noqa: E731
        matches = raw(priv.public_key()) == raw(pub)
    problem = None
    if get_settings().coupon_signing_key and priv is None:
        problem = "COUPON_SIGNING_KEY in .env isn't a valid key."
    elif priv and pub is None:
        problem = "This copy has a signing key but its image has no public key — run scripts/coupon-keys.sh, then rebuild."
    elif matches is False:
        problem = ("COUPON_SIGNING_KEY doesn't match the public key in this image (app/coupon_public_key.txt): "
                   "codes made here would be refused everywhere. Rebuild the image after running scripts/coupon-keys.sh.")
    return {"can_check": pub is not None, "can_make": bool(priv and pub and matches), "problem": problem}


# ---------------------------------------------------------------- install ID
def _b32(raw: bytes) -> str:
    return base64.b32encode(raw).decode().rstrip("=")


def _unb32(text: str) -> bytes:
    return base64.b32decode(text + "=" * (-len(text) % 8))


def install_id(db: Session) -> str:
    """This copy's ID (made once, kept in its database): 10 characters, shown as XXXXX-XXXXX."""
    from .models import SiteInfo
    row = db.get(SiteInfo, "install_id")
    if row is None:
        row = SiteInfo(key="install_id", value=_b32(secrets.token_bytes(6))[:10])
        db.add(row)
        db.commit()
    return f"{row.value[:5]}-{row.value[5:]}"


def _install_bytes(text: str) -> bytes:
    clean = "".join(ch for ch in text.upper() if ch.isalnum())
    if len(clean) != 10:
        raise CodeError("An install ID has 10 letters and digits, like K7Q2M-9XA3F.")
    try:
        return _unb32(clean)[:6]
    except ValueError as exc:
        raise CodeError("That isn't an install ID (they use the letters A–Z and the digits 2–7).") from exc


def install_label(text: str) -> str:
    """An install ID as it's shown: XXXXX-XXXXX."""
    clean = "".join(ch for ch in text.upper() if ch.isalnum())
    return f"{clean[:5]}-{clean[5:]}"


def _email_bytes(email: str) -> bytes:
    return hashlib.sha256(email.strip().lower().encode()).digest()[:6]


def course_tag(slug: str | None) -> bytes:
    return hashlib.sha256(slug.encode()).digest()[:4] if slug else b"\0\0\0\0"


def _course_for(tag: bytes) -> str | None:
    if tag == b"\0\0\0\0":
        return None
    for topic in registry.topics.values():
        if course_tag(topic.slug) == tag:
            return topic.slug
    raise CodeError("This code is for a course that isn't on this site.")


# ---------------------------------------------------------------- make and read codes
def make(*, kind: int, bound_to: str, last_day: date, topic_slug: str | None) -> tuple[str, Code]:
    key = private_key()
    if key is None or not signing_state()["can_make"]:
        raise CodeError(signing_state()["problem"] or "This copy can't make signed codes: COUPON_SIGNING_KEY isn't set.")
    bound = _install_bytes(bound_to) if kind == KIND_INSTALL else _email_bytes(bound_to)
    cid = secrets.token_bytes(5)
    code_id = _b32(cid)                     # 8 characters
    days = (last_day - EPOCH).days
    if not 0 <= days < 65536:
        raise CodeError("Pick a last day after 2020.")
    body = _BODY.pack(VERSION, cid, kind, bound, days, course_tag(topic_slug))
    text = PREFIX + "-" + _b32(body + key.sign(body))
    return text, Code(code_id, kind, bound, last_day, course_tag(topic_slug))


def looks_signed(text: str) -> bool:
    return _clean(text).startswith(PREFIX) and len(_clean(text)) > 60


def canonical(text: str) -> str:
    """The code as it's shown and sent back: "SF1-" and the rest, upper case, without spaces."""
    clean = _clean(text)
    return PREFIX + "-" + clean[len(PREFIX):]


def _clean(text: str) -> str:
    return "".join(ch for ch in (text or "").upper() if ch.isalnum())


def read(text: str) -> Code:
    """Checks the signature and the format; raises CodeError. Doesn't check who may use it (see check)."""
    clean = _clean(text)
    if not clean.startswith(PREFIX):
        raise CodeError("This coupon code isn't valid.")
    pub = public_key()
    if pub is None:
        raise CodeError("This site can't check signed codes yet (its image has no public key).")
    try:
        raw = _unb32(clean[len(PREFIX):])
    except ValueError as exc:
        raise CodeError("This code isn't complete — copy all of it.") from exc
    if len(raw) != _BODY.size + SIG_LEN:
        raise CodeError("This code isn't complete — copy all of it.")
    body, sig = raw[:_BODY.size], raw[_BODY.size:]
    try:
        pub.verify(sig, body)
    except InvalidSignature as exc:
        raise CodeError("This code isn't valid here (it wasn't made for this site, or it was changed).") from exc
    version, cid, kind, bound, days, tag = _BODY.unpack(body)
    if version != VERSION or kind not in (KIND_INSTALL, KIND_EMAIL):
        raise CodeError("This code is from a newer version of SkillForge.")
    return Code(_b32(cid), kind, bound, EPOCH + timedelta(days=days), tag)


# ---------------------------------------------------------------- cancelled codes
def parse_cancelled(text: str) -> set[str]:
    """The code ids in a cancelled-codes file ("P-XXXXXXXX" per line; # starts a comment)."""
    out = set()
    for line in text.splitlines():
        word = line.split("#", 1)[0].strip().upper()
        if word.startswith(LOCAL_PREFIX):
            word = word[len(LOCAL_PREFIX):]
        if len(word) == 8 and word.isalnum():
            out.add(word)
    return out


@lru_cache(maxsize=1)
def cancelled_in_image() -> frozenset[str]:
    try:
        return frozenset(parse_cancelled(CANCELLED_FILE.read_text(encoding="utf-8")))
    except OSError:
        return frozenset()


def is_cancelled(db: Session, code_id: str) -> bool:
    """Cancelled in this image's list, or cancelled here (a code this copy made and an admin cancelled)."""
    if code_id in cancelled_in_image():
        return True
    from .models import SignedCode
    return db.scalar(select(SignedCode.id).where(SignedCode.code_id == code_id,
                                                 SignedCode.cancelled_at.is_not(None))) is not None


def cancelled_here(db: Session) -> list[str]:
    """The codes this copy made that an admin cancelled, as P-XXXXXXXX (for the next image's cancelled_codes.txt)."""
    from .models import SignedCode
    return sorted(LOCAL_PREFIX + c for c in db.scalars(select(SignedCode.code_id).where(SignedCode.cancelled_at.is_not(None))))


def check(db: Session, code: Code, email: str, topic_slug: str) -> str | None:
    """Raises CodeError if this learner can't use the code on this course; returns the code's course (None = all)."""
    if is_cancelled(db, code.id):
        raise CodeError("This code was cancelled by the person who made it.")
    if code.kind == KIND_INSTALL and code.bound != _install_bytes(install_id(db)):
        raise CodeError("This code was made for another copy of SkillForge (a different install ID).")
    if code.kind == KIND_EMAIL and code.bound != _email_bytes(email):
        raise CodeError("This code was made for another account (a different email address).")
    if ends(code.last_day) < datetime.now(UTC):
        raise CodeError("This code has expired.")
    course = _course_for(code.course_tag)
    if course and course != topic_slug:
        other = registry.topic(course)
        raise CodeError(f"This code is for {other.title if other else 'another course'}, not this one.")
    return course


def local_coupon(db: Session, code: Code, course: str | None):
    """The one-use 100% coupon this signed code stands for in this copy's database (made the first time)."""
    from .models import Coupon
    row = db.scalar(select(Coupon).where(Coupon.code == code.local_code))
    if row is None:
        kind = "this copy" if code.kind == KIND_INSTALL else "one email address"
        row = Coupon(code=code.local_code, percent_off=100, topic_slug=course, max_uses=1,
                     valid_until=ends(code.last_day), active=True,
                     note=f"Signed code made on another copy, for {kind}")
        db.add(row)
        db.flush()
    return row


def ends(last_day: date) -> datetime:
    """A code works through the end of its last day in India (like the site's other coupons)."""
    return datetime.combine(last_day, time(23, 59, 59), tzinfo=UTC) - timedelta(hours=5, minutes=30)


def describe(kind: int, bound_to: str) -> str:
    return f"install {bound_to}" if kind == KIND_INSTALL else bound_to
