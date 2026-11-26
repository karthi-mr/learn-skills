"""Test helper: read a served attempt's answer key (what a perfect learner would click)."""
import jwt

from app.attempts import Ref, _question
from app.config import get_settings
from app.content.loader import registry


def refs(token: str) -> list[Ref]:
    s = get_settings()
    data = jwt.decode(token, s.jwt_secret, algorithms=[s.jwt_algorithm])
    return [Ref(m, src, i, perm) for m, src, i, perm in data["q"]]


def key(token: str, topic_slug: str) -> list[int]:
    """Correct option index per question, in the SHOWN order."""
    topic = registry.topic(topic_slug)
    return [r.perm.index(_question(topic, r).answer) for r in refs(token)]


def wrong(right: list[int]) -> list[int]:
    return [(a + 1) % 4 for a in right]
