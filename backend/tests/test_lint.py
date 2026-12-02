"""Editor problems (the Problems panel): Python compiler + Pyflakes, Bash ShellCheck — run like learner code."""
import shutil
from types import SimpleNamespace

import pytest

from app.grader.lint import lint_bash, lint_python
from app.routers.playground import LintIn, lint_code


def _short(problems):
    return [(p["line"], p["severity"], p["message"]) for p in problems]


def test_python_syntax_errors_point_at_the_spot():
    p = lint_python("def f(:\n    pass\n")
    assert len(p) == 1 and p[0]["line"] == 1 and p[0]["col"] == 7 and p[0]["severity"] == "error"
    assert lint_python('print("hi"\nx = 1\n')[0]["message"] == "SyntaxError: '(' was never closed"
    assert "IndentationError" in lint_python("if True:\nprint(1)\n")[0]["message"]


def test_python_pyflakes_names_and_unused():
    got = _short(lint_python("import os\n\ndef area(r):\n    unused = 3\n    return pi * r ** 2\n\nprint(aria(2))\n"))
    assert (1, "info", "'os' imported but unused") in got
    assert (4, "info", "local variable 'unused' is assigned to but never used") in got
    assert (5, "error", "undefined name 'pi'") in got and (7, "error", "undefined name 'aria'") in got
    assert lint_python("print(1)\n") == []


def test_python_warnings_and_notebook_cells():
    assert lint_python('path = "C:\\data"\n')[0]["severity"] == "warning"
    assert lint_python("print(df.head())\n", "syntax") == [], "a notebook cell may use names from other cells"
    assert lint_python("print(df.head(\n", "syntax")[0]["severity"] == "error"


def test_notebook_cells_allow_ipython_syntax():
    cell = "%timeit sum(range(9))\nfiles = !ls\nfor f in files:\n    !echo hi\nlen?\n%matplotlib inline\n"
    assert lint_python(cell, "syntax") == []
    assert lint_python("%%bash\necho $((1 +\n", "syntax") == [], "a cell magic's body isn't Python"
    got = lint_python("x = !ls\nprint(x\n", "syntax")
    assert got and got[0]["line"] == 2, "real errors still point at their own line"
    assert lint_python("%timeit 1\n")[0]["severity"] == "error", "outside notebooks it's still a syntax error"


@pytest.mark.skipif(not shutil.which("shellcheck"), reason="ShellCheck isn't installed here")
def test_bash_shellcheck_lines_match_the_editor():
    p = lint_bash("echo hi\ncd /tmp\n")
    assert [(x["line"], x["code"]) for x in p] == [(2, "SC2164")], "line numbers ignore the added #! line"
    assert all(x["source"] == "ShellCheck" for x in lint_bash("for f in $(ls); do echo $f; done\n"))


def test_endpoint_skips_empty_code(monkeypatch):
    monkeypatch.setattr("app.ratelimit.limiter.hit", lambda *a, **k: None)
    assert lint_code(LintIn(lang="python", code="  \n"), SimpleNamespace(id=1)) == {"problems": []}
    assert lint_code(LintIn(lang="python", code="x = (\n"), SimpleNamespace(id=1))["problems"][0]["severity"] == "error"
