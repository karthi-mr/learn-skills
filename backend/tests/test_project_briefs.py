"""Every project must explain itself: no note may send the learner to a brief that doesn't have the answer, and a starter
entry file marked "leave it as it is" must work with a correct solution."""

import re

import pytest
from _paths import NO_REFERENCE, REFERENCE_SOLUTIONS

from app.config import get_settings
from app.content.loader import ContentRegistry

registry = ContentRegistry()
registry.load(get_settings().content_dir)
PROJECTS = [(t, m) for t in registry.topics.values() for m in t.modules
            if m.project is not None and not m.project.notebook and not m.project.web]


def test_see_the_brief_notes_name_things_the_brief_mentions():
    bad = []
    for topic, module in PROJECTS:
        project = module.project
        for file, text in {project.entrypoint: project.starter or "", **project.starter_files}.items():
            for note in re.findall(r"TODO:(.*?)— see the brief", text):
                names = re.findall(r"/[\w/{}-]+|[A-Za-z_]\w+", note)
                missing = [n for n in names if n not in project.brief]
                if missing or not names:
                    bad.append(f"{topic.slug}/{module.slug} {file}: {', '.join(missing) or 'names nothing'}")
    assert not bad, "say what these are in the starter or the brief:\n" + "\n".join(bad)


def test_every_code_project_shows_an_example():
    bad = [f"{t.slug}/{m.slug}" for t, m in PROJECTS
           if "```" not in m.project.brief and "worked example" not in m.project.brief.lower()]
    assert not bad, f"add a worked example to these briefs: {bad}"


@pytest.mark.skipif(REFERENCE_SOLUTIONS is None, reason=NO_REFERENCE)
def test_ready_made_javascript_entry_files_match_the_solution():
    """The learner never edits these, so an export of a name no spec mentions breaks a correct solution."""
    def exports(source: str) -> list[str]:
        return sorted(line for line in source.splitlines() if line.startswith("export "))

    bad = []
    for topic, module in PROJECTS:
        project = module.project
        if topic.slug not in ("javascript", "typescript", "react") or "Leave it as it is" not in project.brief:
            continue
        folder = next(p for p in (REFERENCE_SOLUTIONS / topic.slug).iterdir() if p.name.endswith(module.slug))
        if exports(project.starter) != exports((folder / project.entrypoint).read_text(encoding="utf-8")):
            bad.append(f"{topic.slug}/{module.slug}")
    assert not bad, f"starter and solution export different names: {bad}"


def test_algorithm_speed_checks_measure_the_code_not_the_computer():
    """Clock time includes pauses of a busy computer, so a correct solution could lose points. Use time.process_time()."""
    bad = [f"{t.slug}/{m.slug} {c['id']}" for t, m in PROJECTS if t.slug in ("dsa", "interview-prep")
           for c in m.project.criteria if re.search(r"perf_counter|monotonic|time\.time\(", c.get("tests") or "")]
    assert not bad, f"these measure clock time: {bad}"
