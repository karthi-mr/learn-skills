"""Outgoing email (password resets). Optional: without SMTP_HOST the message is logged instead."""

from __future__ import annotations

import logging
import smtplib
import ssl
from email.message import EmailMessage

from .config import get_settings

log = logging.getLogger("skillforge.mail")


def send(to: str, subject: str, body: str, user_id: int | None = None) -> None:
    settings = get_settings()
    if not settings.smtp_host:
        log.warning("SMTP is not configured — email for user id %s not sent. Subject: %s\n%s", user_id, subject, body)
        return
    msg = EmailMessage()
    msg["From"], msg["To"], msg["Subject"] = settings.smtp_from, to, subject
    msg.set_content(body)
    try:
        if settings.smtp_port == 465:
            server = smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, context=ssl.create_default_context(), timeout=20)
        else:
            server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)
            if settings.smtp_starttls:
                server.starttls(context=ssl.create_default_context())
        with server:
            if settings.smtp_user:
                server.login(settings.smtp_user, settings.smtp_password or "")
            server.send_message(msg)
    except Exception as exc:  # noqa: BLE001 — never leak SMTP failures to the requester
        log.error("Sending email to user id %s failed: %s", user_id, exc)
