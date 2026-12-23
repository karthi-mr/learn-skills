"""Content files must parse into the shapes the frontend renders.

An unquoted list item such as `- Run an A/B test: p-values, power` parses as a mapping, not a string; the module page
renders outcomes as text and crashed (blank page) on such an item. Quote list items that contain ": ".
"""

from pathlib import Path

import pytest
import yaml

from app.config import get_settings

TOPICS = get_settings().content_dir     # backend/content/topics, or /code/content/topics in the image (CI mounts the tests apart)


def test_outcomes_and_tags_are_plain_strings():
    bad = []
    for path in sorted(TOPICS.rglob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        for key in ("outcomes", "tags"):
            for i, item in enumerate(data.get(key) or []):
                if not isinstance(item, str):
                    bad.append(f"{path.relative_to(TOPICS)} {key}[{i}] = {item!r}")
    assert not bad, "quote these list items (they contain ': '):\n" + "\n".join(bad)


def test_every_lesson_starts_with_its_title():
    """The lesson page takes its big title from the text, so a lesson without a "# " heading opens without one."""
    bad = []
    for path in sorted(TOPICS.glob("*/modules/*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        for section in data.get("sections") or []:
            if not section["content"].lstrip().startswith("# "):
                bad.append(f"{path.relative_to(TOPICS)} {section['slug']}")
    assert not bad, "start these lessons with a '# Title' line:\n" + "\n".join(bad)


def test_loader_turns_a_mapping_outcome_back_into_text():
    from app.content.loader import _as_text

    assert _as_text({"Run an A/B test": "p-values, power"}) == "Run an A/B test: p-values, power"
    assert _as_text("plain") == "plain"


def test_working_is_loaded_and_returned_when_grading():
    from app.attempts import Ref, grade
    from app.config import get_settings
    from app.content.loader import registry

    registry.load(get_settings().content_dir)
    topic = registry.topic("math-ai-dsa")
    module = topic.modules[0]
    section = module.sections[0]
    i = next(n for n, q in enumerate(section.quiz) if q.working)
    q = section.quiz[i]
    ref = Ref(module.slug, section.slug, i, list(range(len(q.options))))
    _, review, _ = grade(topic, [ref], [q.answer])
    assert review[0]["correct"] and review[0]["working"] == q.working and "**" in q.working


def test_every_lesson_figure_has_a_rendered_image():
    """```python blocks starting with `# figure: name` show frontend/public/figures/<name>.png — run
    scripts/render_figures.py after adding or changing one."""
    import re

    figures = Path(__file__).resolve().parents[2] / "frontend" / "public" / "figures"
    if not figures.parent.exists():
        pytest.skip("frontend not available (backend-only checkout/image)")
    missing = []
    for path in sorted(TOPICS.rglob("*.yaml")):
        for name in re.findall(r"```python\n\s*# figure: ([a-z0-9-]+)", path.read_text(encoding="utf-8")):
            if not (figures / f"{name}.png").exists():
                missing.append(f"{path.relative_to(TOPICS)}: {name}")
    assert not missing, "render these with scripts/render_figures.py:\n" + "\n".join(missing)
