"""Playground code tabs: saved snippets (CRUD, ownership, limits), runs with extra files (main.py + utils.py…),
Format document (ruff / shfmt) and ShellCheck quick fixes."""
import shutil

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import snippets as sn
from app.config import get_settings
from app.db import Base
from app.grader.lint import FormatError, format_code, lint_bash
from app.grader.service import ProjectFileError, run_javascript, run_python, run_shell, run_typescript
from app.models import User

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")
needs_kit = pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(), reason="tsc/esbuild are in the Docker image's toolkit")


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


def _user(db, n):
    u = User(email=f"sn{n}@example.com", name=f"SN {n}", password_hash="x")
    db.add(u); db.commit(); return u


FILES = [{"name": "main.py", "content": "from utils import add\nprint(add(1, 2))\n"}, {"name": "utils.py", "content": "def add(a, b):\n    return a + b\n"}]


def test_snippet_crud_and_ownership(db):
    a, b = _user(db, 1), _user(db, 2)
    made = sn.create(db, a, "python", "  ", FILES, "5")
    assert made["title"] == "Untitled snippet" and made["files"] == FILES and made["stdin"] == "5" and made["preview"] == "from utils import add"
    assert sn.get(db, b, made["id"]) is None and sn.update(db, b, made["id"], "x") is None and not sn.delete(db, b, made["id"])
    sn.update(db, a, made["id"], title="Adder", files=FILES[:1], stdin="")
    got = sn.get(db, a, made["id"])
    assert got["title"] == "Adder" and got["file_count"] == 1 and got["stdin"] == ""
    sn.create(db, a, "bash", "Script", [{"name": "main.sh", "content": "echo hi"}])
    assert [s["lang"] for s in sn.listing(db, a)] == ["bash", "python"] and len(sn.listing(db, a, "python")) == 1
    assert sn.listing(db, b) == []
    assert sn.delete(db, a, made["id"]) and sn.get(db, a, made["id"]) is None


def test_snippet_limits(db):
    a = _user(db, 3)
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "ruby", "x", FILES)
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "python", "x", [{"name": "../evil.py", "content": ""}])
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "python", "x", [{"name": "a.py"}, {"name": "a.py"}])
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "python", "x", [{"name": f"f{i}.py"} for i in range(9)])
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "python", "x", [{"name": "big.py", "content": "x" * 210_000}])
    for i in range(sn.MAX_PER_USER):
        sn.create(db, a, "python", f"s{i}", FILES[:1])
    with pytest.raises(sn.SnippetError):
        sn.create(db, a, "python", "one too many", FILES[:1])


def test_python_runs_with_extra_files():
    out = run_python(FILES[0]["content"], "", FILES[1:])
    assert out["exit_code"] == 0 and out["stdout"].strip() == "3"
    # without extra files the main file still runs isolated
    assert run_python("import sys; print(sys.flags.isolated)")["stdout"].strip() == "1"
    out = run_python("from utils import boom\nboom()\n", "", [{"name": "utils.py", "content": "def boom():\n    raise ValueError('bad')\n"}])
    assert out["exit_code"] != 0 and 'File "' in out["stderr"] and "utils.py\", line 2" in out["stderr"]


@pytest.mark.parametrize("name", ["../x.py", "main.py", "a/b.py", ".hidden.py", "x.exe", "package.json", "node_modules"])
def test_bad_extra_file_names_are_refused(name):
    with pytest.raises(ProjectFileError):
        run_python("print(1)", "", [{"name": name, "content": ""}])


def test_bash_sources_extra_files():
    out = run_shell("source ./lib.sh\ngreet Asha\n", "", files=[{"name": "lib.sh", "content": "greet() { echo \"hi $1\"; }\n"}])
    assert out["exit_code"] == 0 and out["stdout"].strip() == "hi Asha"


@needs_node
def test_javascript_imports_extra_files():
    out = run_javascript("import { add } from './utils.js'\nconsole.log(add(2, 3))", "", None,
                         [{"name": "utils.js", "content": "export const add = (a, b) => a + b\n"}])
    assert out["exit_code"] == 0 and out["stdout"].strip() == "5"


@needs_node
@needs_kit
def test_typescript_bundles_extra_files_and_reports_their_type_errors():
    files = [{"name": "utils.ts", "content": "export function add(a: number, b: number): number {\n  return a + b\n}\nexport const bad: number = 'x'\n"}]
    out = run_typescript("import { add } from './utils'\nconsole.log(add(4, 5))\n", "", files)
    assert out["exit_code"] == 0 and out["stdout"].strip() == "9", out
    assert [(e["file"], e["line"]) for e in out["type_errors"]] == [("utils.ts", 4)]


@pytest.mark.skipif(shutil.which("ruff") is None, reason="ruff is in the Docker image")
def test_format_python():
    assert format_code("python", "x=[1,2 ,3]\ndef f( a ):\n  return a\n") == "x = [1, 2, 3]\n\n\ndef f(a):\n    return a\n"
    with pytest.raises(FormatError, match="line 1"):
        format_code("python", "def f(:\n")


@pytest.mark.skipif(shutil.which("shfmt") is None, reason="shfmt is in the Docker image")
def test_format_bash():
    assert format_code("bash", "if true; then\necho hi\nfi\n", 2) == "if true; then\n  echo hi\nfi\n"
    with pytest.raises(FormatError):
        format_code("bash", "if true; then\n")


@pytest.mark.skipif(shutil.which("shellcheck") is None, reason="shellcheck is in the Docker image")
def test_shellcheck_quick_fix_is_passed_through():
    probs = lint_bash('name=$1\necho $name\n')
    quoted = next(p for p in probs if p["code"] == "SC2086")
    assert quoted["fix"] and {r["text"] for r in quoted["fix"]} == {'"'} and all(r["line"] == 2 for r in quoted["fix"])
