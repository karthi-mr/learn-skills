"""Module-end notebooks: every reference solution passes its hidden checks, untouched starter code doesn't,
and grading scores tasks like a project."""
import pytest

pd = pytest.importorskip("pandas")
pytest.importorskip("numpy")

from app.config import get_settings  # noqa: E402
from app.content.loader import registry  # noqa: E402
from app.grader import notebook as nb  # noqa: E402


def _notebook_modules():
    registry.load(get_settings().content_dir)
    return [(t.slug, m) for t in registry.topics.values() for m in t.modules if m.project and m.project.notebook]


@pytest.mark.parametrize("topic_slug,module", _notebook_modules(), ids=lambda v: getattr(v, "slug", v))
def test_solutions_pass_and_starters_fail(topic_slug, module):
    notebook = module.project.notebook
    tasks = [c for c in notebook["cells"] if c["type"] == "task"]
    assert sum(t["points"] for t in tasks) == 100
    solved = nb.grade_notebook(module.project, {t["id"]: t["solution"] for t in tasks})
    failing = [c["id"] for c in solved["criteria"] if not c["passed"]]
    assert not failing and solved["score"] == 100, f"reference solutions fail: {failing}"
    starter = nb.grade_notebook(module.project, {})
    assert starter["score"] == 0, f"starter code already passes: {[c['id'] for c in starter['criteria'] if c['passed']]}"


def test_runner_shares_state_reports_errors_and_runs_checks():
    out = nb.execute([
        {"id": "a", "code": "x = 2\nx * 3", "check": None},
        {"id": "b", "code": "y = x + 1", "check": "assert y == 3, 'y should be 3'"},
        {"id": "c", "code": "z = undefined_name", "check": "assert True"},
        {"id": "d", "code": "print('hi')", "check": "assert False, 'nope'"},
    ])
    a, b, c, d = out["cells"]
    assert a["display"] == "6" and b["check"]["passed"]
    assert "NameError" in c["error"] and not c["check"]["passed"]
    assert d["stdout"] == "hi\n" and d["check"] == {"passed": False, "message": "nope"}


def test_runner_captures_matplotlib_figures_after_the_check():
    pytest.importorskip("matplotlib")
    import base64
    out = nb.execute([
        {"id": "p", "code": "import matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nax.plot([1, 2, 3])\nax.set_title('T')",
         "check": "assert ax.get_title() == 'T' and len(ax.lines) == 1"},
        {"id": "q", "code": "x = 1", "check": None},
    ])
    p, q = out["cells"]
    assert p["check"]["passed"] and p["display"] is None           # the Text returned by set_title isn't echoed
    assert len(p["images"]) == 1 and base64.b64decode(p["images"][0])[:4] == b"\x89PNG"
    assert q["images"] == []                                         # figures are closed after each cell
