"""Content files must parse into the shapes the frontend renders.

An unquoted list item such as `- Run an A/B test: p-values, power` parses as a mapping, not a string; the module page
renders outcomes as text and crashed (blank page) on such an item. Quote list items that contain ": ".
"""

from pathlib import Path

import yaml

TOPICS = Path(__file__).resolve().parents[1] / "content" / "topics"


def test_outcomes_and_tags_are_plain_strings():
    bad = []
    for path in sorted(TOPICS.rglob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        for key in ("outcomes", "tags"):
            for i, item in enumerate(data.get(key) or []):
                if not isinstance(item, str):
                    bad.append(f"{path.relative_to(TOPICS)} {key}[{i}] = {item!r}")
    assert not bad, "quote these list items (they contain ': '):\n" + "\n".join(bad)


def test_loader_turns_a_mapping_outcome_back_into_text():
    from app.content.loader import _as_text

    assert _as_text({"Run an A/B test": "p-values, power"}) == "Run an A/B test: p-values, power"
    assert _as_text("plain") == "plain"
