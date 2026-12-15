"""The public legal pages (/terms, /privacy, /refund, /contact): the site's contact details and the facts the
policies describe (which outside services this copy actually uses). No account needed; nothing about learners."""

from typing import Any

from fastapi import APIRouter

from .. import release_notes
from ..config import get_settings

router = APIRouter(prefix="/api", tags=["legal"])

# The date the policy wording last changed (the pages show it). Update it whenever the text in LegalPage.jsx changes.
POLICIES_UPDATED = "2026-12-10"
REQUIRED = ("legal_name", "contact_email", "contact_address")


def legal_details() -> dict[str, Any]:
    s = get_settings()
    missing = [k for k in REQUIRED if not str(getattr(s, k) or "").strip()]
    return {
        "app_name": s.app_name,
        "site": s.public_url.rstrip("/"),
        "legal_name": s.legal_name.strip(),
        "contact_email": s.contact_email.strip(),
        "contact_phone": s.contact_phone.strip(),
        "contact_address": s.contact_address.strip(),
        "grievance_officer": (s.grievance_officer or s.legal_name).strip(),
        "jurisdiction": s.legal_jurisdiction.strip(),
        "refund_days": max(0, s.refund_days),
        "updated": POLICIES_UPDATED,
        "configured": not missing,
        "missing": [k.upper() for k in missing],
        # which outside services this copy uses, so the privacy policy lists only real ones
        "services": {"payments": bool(s.razorpay_key_id), "email": bool(s.smtp_host),
                     "ai_explain": bool(s.anthropic_api_key)},
    }


@router.get("/legal")
def legal() -> dict[str, Any]:
    return legal_details()


@router.get("/release-notes")
def notes() -> dict[str, Any]:
    """What's new: every version's changes, newest first. Public, like the legal pages (nothing private in it)."""
    return release_notes.load()
