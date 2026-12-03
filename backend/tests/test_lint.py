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


def test_python_call_arguments_like_pylance():
    code = "def sum_2(a, b):\n    return a + b\n\nsum_2(2,3,2)\n"
    p = [x for x in lint_python(code) if x["code"] == "reportCallIssue"]
    assert [(x["line"], x["col"], x["end_col"], x["message"]) for x in p] == [(4, 11, 12, "Expected 2 positional arguments")]
    got = _short(lint_python("def f(a, b=1, *, c):\n    pass\nf(1, c=2)\nf(1)\nf(1, d=3, c=1)\nf(1, a=2, c=3)\nf(*xs)\n"))
    assert got == [(4, "error", "Argument missing for parameter 'c'"), (5, "error", "No parameter named 'd'"),
                   (6, "error", "Multiple values for argument 'a'"), (7, "error", "undefined name 'xs'")]
    cls = _short(lint_python("class P:\n    def __init__(self, x):\n        self.x = x\n\nP(1, 2)\nlen(1, 2)\n"))
    assert cls == [(5, "error", "Expected 1 positional argument"), (6, "error", "Expected 1 positional argument")]
    rebound = lint_python("def g(a):\n    pass\n\ng = print\ng(1, 2)\n")
    assert not [x for x in rebound if x["code"] == "reportCallIssue"], "a rebound name isn't checked"
    assert lint_python("def g(a):\n    pass\n", "syntax") == []


def test_notebook_cells_check_calls_to_functions_from_other_cells():
    cells = ["def sum_2(a, b):\n    return a + b\n", "import math\n"]
    got = lint_python("sum_2(2, 3, 2)\nlen(1, 2)\n", "syntax", cells)
    assert [(p["line"], p["message"]) for p in got] == [(1, "Expected 2 positional arguments"), (2, "Expected 1 positional argument")]
    assert lint_python("sum_2(2, 3, 2)\n", "syntax") == [], "without the other cells nothing is known about sum_2"
    redefined = cells + ["def sum_2(*xs):\n    return sum(xs)\n"]
    assert lint_python("sum_2(2, 3, 2)\n", "syntax", redefined) == [], "defined twice: either may be the one that ran"
    assert lint_python("sum_2(1, 2, 3)\n", "syntax", cells + ["from helpers import *\n"]) == []
    assert lint_python("sum_2(1, 2, 3)\n", "syntax", cells + ["%%bash\necho hi\n", "def broken(:\n"])[0]["code"] == "reportCallIssue"


def test_python_method_calls_are_checked():
    code = (
        "class Person:\n"
        "    def __init__(self, name):\n        self.name = name\n"
        "    def greet(self, other):\n        return self.shout(other, 1)\n"
        "    def shout(self, x):\n        return x\n"
        "    @staticmethod\n    def make(a):\n        return a\n"
        "    @property\n    def tag(self):\n        return self.name\n"
        "p = Person('a')\np.greet()\np.greet(1, 2)\nPerson.make(1, 2)\np.greet(1)\n"
    )
    got = [(p["line"], p["message"]) for p in lint_python(code)]
    assert got == [(5, "Expected 1 positional argument"), (15, "Argument missing for parameter 'other'"),
                   (16, "Expected 1 positional argument"), (17, "Expected 1 positional argument")]
    inherited = "class A:\n    def f(self):\n        pass\nclass B(A):\n    def f(self, x):\n        pass\na = A()\na.f(1)\n"
    assert lint_python(inherited) == [], "a subclass may be what a variable really holds"
    replaced = "class A:\n    def f(self):\n        pass\n    def g(self):\n        self.f = print\na = A()\na.f(1)\n"
    assert lint_python(replaced) == [], "self.f = … replaces the method"


def test_calls_to_functions_from_other_files_are_checked():
    utils = "def add(a, b):\n    return a + b\nclass Box:\n    def put(self, x):\n        pass\n"
    code = "from utils import add, Box\nimport utils as u\nadd(1)\nu.add(1, 2, 3)\nBox().put()\nb = Box()\nb.put(1, 2)\n"
    got = [(p["line"], p["message"]) for p in lint_python(code, "full", None, {"utils": utils})]
    assert got == [(3, "Argument missing for parameter 'b'"), (4, "Expected 2 positional arguments"),
                   (7, "Expected 1 positional argument")]
    assert lint_python(code, "full", None, {}) == [], "without the file nothing is known about add"
    assert lint_python(code, "full", None, {"utils": "from x import *\n"}) == []
    assert lint_python(code, "full", None, {"utils": "def add(:\n"}) == [], "a broken file is skipped"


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
