"""Finding e-mails and masking IP addresses."""

import re


EMAIL = re.compile(r"\b[\w.+-]+@[\w-]+(?:\.[\w-]+)+\b")


IP_LAST_OCTET = re.compile(r"\b((?:\d{1,3}\.){3})\d{1,3}\b")


def extract_emails(text: str) -> list[str]:
    return sorted({e.lower() for e in EMAIL.findall(text)})


def mask_ips(text: str) -> str:
    return IP_LAST_OCTET.sub(r"\1xxx", text)
