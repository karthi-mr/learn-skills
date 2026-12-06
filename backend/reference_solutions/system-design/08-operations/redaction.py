"""Redacting secrets from logs."""

import re


_EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")


_CARD = re.compile(r"(?<![\d])(?:\d[ -]?){12,15}\d(?![\d])")


_BEARER = re.compile(r"(Bearer\s+)[\w.~+/=-]+")


_PASSWORD = re.compile(r"(password=)[^\s&,]*", re.IGNORECASE)


def _mask_card(m: re.Match) -> str:
    digits = re.sub(r"\D", "", m.group(0))
    return f"[card ****{digits[-4:]}]"


def redact(line: str) -> str:
    line = _EMAIL.sub("[email]", line)
    line = _BEARER.sub(r"\1[token]", line)
    line = _PASSWORD.sub(r"\1[redacted]", line)
    return _CARD.sub(_mask_card, line)
