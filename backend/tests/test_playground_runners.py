"""The Playground's JavaScript and TypeScript runners (Node.js in the sandbox)."""
import shutil

import pytest

from app.config import get_settings
from app.grader.service import run_javascript, run_typescript

needs_node = pytest.mark.skipif(shutil.which("node") is None, reason="Node.js not installed")


@needs_node
def test_javascript_runs_modules_await_and_stdin():
    out = run_javascript("const r = await Promise.resolve([3, 1, 2].toSorted()); console.log(r.join(','))")
    assert out["exit_code"] == 0 and out["stdout"].strip() == "1,2,3"
    out = run_javascript("import { readFileSync } from 'node:fs'; console.log('hi ' + readFileSync(0, 'utf8').trim())", "Asha")
    assert out["stdout"].strip() == "hi Asha"


@needs_node
def test_javascript_errors_are_readable():
    out = run_javascript('throw new Error("boom")')
    assert out["exit_code"] != 0 and "Error: boom" in out["stderr"]
    assert "main.mjs:1" in out["stderr"] and "/tmp" not in out["stderr"]      # sandbox paths are hidden


@needs_node
@pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(), reason="jsdom is in the Docker image's toolkit")
def test_javascript_runs_against_a_page():
    code = (
        "const ul = document.querySelector('#list');\n"
        "ul.append(Object.assign(document.createElement('li'), { textContent: '<b>safe</b>' }));\n"
        "document.querySelector('button').addEventListener('click', (e) => { e.target.textContent = 'clicked'; });\n"
        "document.querySelector('button').click();\n"
        "localStorage.setItem('k', '1');\n"
        "console.log(document.title, ul.children.length, localStorage.getItem('k'), typeof window);"
    )
    out = run_javascript(code, html="<title>T</title><ul id=list></ul><button>Go</button>")
    assert out["exit_code"] == 0, out["stderr"]
    assert out["stdout"].strip() == "T 1 1 object"
    assert out["page"] == '<ul id="list"><li>&lt;b&gt;safe&lt;/b&gt;</li></ul><button>clicked</button>'
    out = run_javascript("document.querySelector('#nope').textContent = 'x'", html="<p>hi</p>")
    assert out["exit_code"] != 0 and "main.mjs:1" in out["stderr"] and "dom.mjs" not in out["stderr"]
    assert out["page"] == "<p>hi</p>"
    assert "page" not in run_javascript("console.log(1)")


@needs_node
@pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(), reason="TypeScript toolkit is in the Docker image")
def test_typescript_reads_stdin():
    out = run_typescript("import { readFileSync } from 'node:fs'\nconst n: number = Number(readFileSync(0, 'utf8'))\nconsole.log(n * 2)", "21")
    assert out["stdout"].strip() == "42"
