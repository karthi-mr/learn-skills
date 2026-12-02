"""Related lessons (app/related.py) and each topic's further reading (topic.yaml)."""

import pytest

from app.config import get_settings
from app.content.loader import registry
from app.related import related_lessons

TOPICS = get_settings().content_dir     # backend/content/topics, or /code/content/topics in the image (CI mounts the tests apart)


@pytest.fixture(scope="module", autouse=True)
def _content():
    registry.load(TOPICS)


def test_related_lessons_are_sensible():
    keys = [(t.slug, m.slug, s.slug) for t in registry.topics.values() for m in t.modules for s in m.sections]
    with_some = 0
    for t, m, s in keys:
        rel = related_lessons(t, m, s)
        assert len(rel) <= 4
        assert all((r["topic"], r["module"], r["section"]) != (t, m, s) for r in rel), "never the lesson itself"
        assert len({(r["topic"], r["module"], r["section"]) for r in rel}) == len(rel), "no duplicates"
        assert all(r["title"] and r["topic_title"] for r in rel)
        assert sum(1 for r in rel if (r["topic"], r["module"]) == (t, m)) <= 2, "at most two from the same module"
        assert [r["score"] for r in rel] == sorted((r["score"] for r in rel), reverse=True)
        with_some += bool(rel)
    assert with_some > 0.85 * len(keys), "most lessons have something related"


def test_related_crosses_topics_when_the_subject_matches():
    dns = [(t.slug, m.slug, s.slug) for t in registry.topics.values() for m in t.modules for s in m.sections
           if "DNS" in s.title and t.slug == "linux"]
    assert dns
    rel = related_lessons(*dns[0])
    assert any(r["topic"] != "linux" and "DNS" in r["title"] for r in rel), rel


def test_every_topic_has_further_reading():
    for t in registry.topics.values():
        assert 2 <= len(t.further_reading) <= 6, t.slug
        for link in t.further_reading:
            assert link["title"] and link["url"].startswith("https://"), (t.slug, link)
