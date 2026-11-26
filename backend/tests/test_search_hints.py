"""Lesson search and progressive project hints."""

from collections import Counter

import pytest

from app.config import get_settings
from app.content.loader import registry
from app.hints import FOCUS_AFTER, REVEAL_AFTER, build_hints, failure_counts
from app.search import plain_text, search, terms_of


@pytest.fixture(scope="module", autouse=True)
def _content():
    registry.load(get_settings().content_dir)


def test_plain_text_keeps_code_drops_chart_json():
    md = "# Title\n\nSome **bold** text.\n\n```python\nprint('hi')\n```\n\n```chart\n{\"type\": \"bar\"}\n```\n"
    text = plain_text(md)
    assert "print('hi')" in text and "bold" in text
    assert "```" not in text and '"type"' not in text and "**" not in text


def test_terms_are_normalised():
    assert terms_of("  useEffect  Cleanup useeffect ") == ["useeffect", "cleanup"]
    assert terms_of("a") == []


@pytest.mark.parametrize("query,topic,title_part", [
    ("awk", "linux", "awk"),
    ("binary search", "dsa", "Binary Search"),
    ("useOptimistic", "react", "useOptimistic"),
    ("JWT", "fastapi", "JWT"),
])
def test_best_hit_is_the_lesson_about_it(query, topic, title_part):
    hits = search(query)
    assert hits, query
    assert hits[0]["topic"]["slug"] == topic
    assert title_part.lower() in hits[0]["section"]["title"].lower()
    assert hits[0]["snippet"]


def test_all_terms_must_match_and_filters_apply():
    assert search("useEffect zzzqqq") == []
    assert all(h["topic"]["slug"] == "python" for h in search("list", topic_slug="python"))
    assert len(search("the", limit=5)) == 5


def test_failure_counts():
    subs = [
        {"criteria": [{"id": "a", "passed": False}, {"id": "b", "passed": True}]},
        {"criteria": [{"id": "a", "passed": False}, {"id": "b", "passed": False}]},
        {},
    ]
    assert failure_counts(subs) == Counter({"a": 2, "b": 1})


def test_hint_levels_escalate():
    module = registry.topic("python").module("basics")
    cid = module.project.criteria[0]["id"]
    assert build_hints(module, "python", Counter()) == {}
    one = build_hints(module, "python", Counter({cid: 1}))[cid]
    assert one["level"] == 0 and "focus" not in one
    two = build_hints(module, "python", Counter({cid: FOCUS_AFTER}))[cid]
    assert two["level"] == 1 and "word_count" in two["focus"] and "check" not in two
    assert two["lesson"]["slug"] == "strings"
    three = build_hints(module, "python", Counter({cid: REVEAL_AFTER}))[cid]
    assert three["level"] == 2 and "from solution import word_count" in three["check"]


@pytest.mark.parametrize("topic_slug", ["python", "fastapi", "dsa", "linux", "react"])
def test_every_criterion_gets_a_next_step(topic_slug):
    topic = registry.topic(topic_slug)
    for module in topic.modules:
        counts = Counter({c["id"]: REVEAL_AFTER for c in module.project.criteria})
        hints = build_hints(module, topic_slug, counts)
        assert set(hints) == {c["id"] for c in module.project.criteria}
        for h in hints.values():
            assert h["level"] >= 1 and h["focus"]


def test_shell_hints_show_commands():
    module = registry.topic("linux").module("bash-basics")
    hints = build_hints(module, "linux", Counter({"greet": FOCUS_AFTER}))
    assert "./toolkit.sh greet Ana" in hints["greet"]["focus"]
