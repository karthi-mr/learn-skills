"""Every project must explain itself: no note may send the learner to a brief that doesn't have the answer, and a starter
entry file marked "leave it as it is" must work with a correct solution."""

import re
import subprocess
import sys

import pytest
from _paths import NO_REFERENCE, REFERENCE_SOLUTIONS

from app.config import get_settings
from app.content.loader import ContentRegistry
from app.grader.service import _static_check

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


# ---------------------------------------------------------------- the Python course
PYTHON = [m for t, m in PROJECTS if t.slug == "python"]
RUN_EXAMPLE = """
import doctest, sys
sys.path.insert(0, ".")
import solution
names = {n: getattr(solution, n) for n in solution.__all__}
test = doctest.DocTestParser().get_doctest(sys.stdin.read(), names, "brief", "brief", 0)
result = doctest.DocTestRunner(optionflags=doctest.IGNORE_EXCEPTION_DETAIL, verbose=False).run(test)
sys.exit(1 if result.failed or not result.attempted else 0)
"""


def _python(folder, *args, stdin=""):
    return subprocess.run([sys.executable, "-B", *args], cwd=folder, input=stdin, capture_output=True, text=True, timeout=60)


@pytest.mark.skipif(REFERENCE_SOLUTIONS is None, reason=NO_REFERENCE)
@pytest.mark.parametrize("module", PYTHON, ids=lambda m: m.slug)
def test_python_worked_examples_are_true(module, tmp_path):
    """Every Python-course brief shows a console session, and a finished solution really answers like that."""
    example = "\n".join(b for b in re.findall(r"```python\n(.*?)```", module.project.brief, re.DOTALL) if ">>>" in b)
    assert example, "the brief has no console example"
    example = re.sub(r"(Traceback \(most recent call last\)):.*", r"\1:\n    ...", example)
    folder = next(p for p in (REFERENCE_SOLUTIONS / "python").iterdir() if p.name.endswith(module.slug))
    for file in folder.glob("*.py"):
        (tmp_path / file.name).write_text(file.read_text(encoding="utf-8"), encoding="utf-8")
    done = _python(tmp_path, "-c", RUN_EXAMPLE, stdin=example)
    assert done.returncode == 0, done.stdout + done.stderr


@pytest.mark.parametrize("module", PYTHON, ids=lambda m: m.slug)
def test_python_starters_import(module, tmp_path):
    """If a starter doesn't import, "Check my code" fails every check until the very last class exists."""
    for name, text in {module.project.entrypoint: module.project.starter, **module.project.starter_files}.items():
        (tmp_path / name).write_text(text, encoding="utf-8")
    done = _python(tmp_path, "-c", "import sys; sys.path.insert(0, '.'); import solution")
    assert done.returncode == 0, done.stderr
    # and the untouched starter gets nothing for technique
    source = "\n".join([module.project.starter, *module.project.starter_files.values()])
    given = [c["id"] for c in module.project.criteria if c["type"] == "static" and _static_check(c, source, tmp_path)[0]]
    assert not given, f"the starter already passes {given}"


SPELLINGS = [
    ("modules-errors-files", "uses-from", "raise errors.ConfigError('x') from exc", "raise errors.ConfigError('x')"),
    ("oop", "style", "@dataclasses.dataclass(frozen=True)\n@property\n@classmethod\n@abc.abstractmethod",
     "@dataclasses.dataclass(frozen=True)\n@property\n@classmethod"),
    ("pythonic", "style", "yield 1\n@functools.wraps(func)\n@contextlib.contextmanager", "yield 1\n@contextlib.contextmanager"),
    ("quality", "style", "class P(typing.Protocol):\nlogging.getLogger('x')\ndef first[T, D](items): ...",
     "class P:\nlogging.getLogger('x')\ndef first[T, D](items): ..."),
    ("stdlib", "style", "re.finditer(p, s)\nCounter(x)\ndeque(x)", "Counter(x)\ndeque(x)"),
]


@pytest.mark.parametrize(("slug", "check", "good", "bad"), SPELLINGS, ids=[s[0] for s in SPELLINGS])
def test_code_checks_accept_every_usual_spelling(slug, check, good, bad, tmp_path):
    module = next(m for m in PYTHON if m.slug == slug)
    criterion = next(c for c in module.project.criteria if c["id"] == check)
    assert _static_check(criterion, good, tmp_path)[0]
    assert not _static_check(criterion, bad, tmp_path)[0]


def test_find_duplicates_is_timed_by_the_code_not_the_clock():
    module = next(m for m in PYTHON if m.slug == "concurrency")
    tests = next(c["tests"] for c in module.project.criteria if c["id"] == "duplicates")
    assert "process_time" in tests and "perf_counter" not in tests
