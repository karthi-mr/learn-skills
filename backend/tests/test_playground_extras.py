"""Playground: the Bash tab's practice file tree and the Python notebook tab (shared namespace, sample datasets)."""
import json
import shutil
from pathlib import Path
from types import SimpleNamespace

import pytest

from app.grader import notebook as nb
from app.grader.service import PRACTICE_FILES, SAMPLE_DATA, resource_files, run_shell
from app.routers.playground import ScratchCell, ScratchNotebookIn, notebook_datasets, notebook_playground


@pytest.mark.skipif(not shutil.which("bash"), reason="bash not installed")
def test_bash_playground_starts_in_a_fresh_copy_of_the_practice_files():
    out = run_shell("ls\ngrep -c ERROR logs/app.log\nrm -r logs && echo removed", practice=True)
    assert out["exit_code"] == 0, out["stderr"]
    count, removed = out["stdout"].splitlines()[-2], out["stdout"].splitlines()[-1]
    assert "data" in out["stdout"] and "logs" in out["stdout"] and "project" in out["stdout"]
    assert int(count) > 0 and removed == "removed"
    again = run_shell("test -f logs/app.log && echo still-there", practice=True)          # every run starts fresh
    assert again["stdout"].strip() == "still-there"
    assert run_shell("ls | wc -l")["stdout"].strip() == "0"                                  # lesson snippets: empty dir


@pytest.mark.skipif(not shutil.which("bash") or not shutil.which("jq"), reason="bash and jq are in the Docker image")
def test_practice_scripts_and_tools_work():
    out = run_shell("./scripts/backup.sh && jq -r '.[] | select(.cpu > 70) | .name' data/servers.json", practice=True)
    assert out["exit_code"] == 0, out["stderr"]
    assert "Backed up 2 files" in out["stdout"] and "web-1\ndb-1" in out["stdout"]


def test_resource_listing():
    files = {f["path"]: f for f in resource_files(PRACTICE_FILES)}
    assert {"logs/access.log", "logs/app.log", "data/sales.csv", "project/src/app.py", "scripts/backup.sh"} <= files.keys()
    assert files["logs/access.log"]["truncated"] and len(files["logs/access.log"]["content"]) == 6000
    datasets = {d["path"]: d for d in notebook_datasets(None)["datasets"]}
    assert datasets["data/sales.csv"]["rows"] == 500 and "unit_price" in datasets["data/sales.csv"]["columns"]
    assert {p.name for p in SAMPLE_DATA.glob("*.csv")} == {"sales.csv", "weather.csv", "bills.csv", "students.csv"}


def test_scratch_notebook_shares_state_reads_datasets_and_stops_at_upto(monkeypatch):
    pytest.importorskip("pandas")
    monkeypatch.setattr("app.ratelimit.limiter.hit", lambda *a, **k: None)
    body = ScratchNotebookIn(cells=[
        ScratchCell(id="a", code="import pandas as pd\ndf = pd.read_csv('data/weather.csv')\nlen(df)"),
        ScratchCell(id="b", code="df.groupby('city').temp_c.mean().round(1).idxmax()"),
        ScratchCell(id="c", code="print('never')"),
    ], upto="b")
    out = notebook_playground(body, SimpleNamespace(id=1))
    a, b = out["cells"]
    assert a["display"] == "1095" and b["display"] == "'Mumbai'" and not a["error"]


def test_scratch_notebook_rejects_huge_input(monkeypatch):
    from fastapi import HTTPException
    monkeypatch.setattr("app.ratelimit.limiter.hit", lambda *a, **k: None)
    with pytest.raises(HTTPException):
        notebook_playground(ScratchNotebookIn(cells=[ScratchCell(id=str(i), code="x" * 20_000) for i in range(6)]), SimpleNamespace(id=1))


EXAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "src" / "playground" / "notebook-examples.json"


@pytest.mark.skipif(not EXAMPLES.exists(), reason="frontend sources not present")
@pytest.mark.parametrize("example", json.loads(EXAMPLES.read_text()) if EXAMPLES.exists() else [], ids=lambda e: e["id"])
def test_notebook_examples_run_cleanly(example):
    pytest.importorskip("matplotlib")
    pytest.importorskip("seaborn")
    cells = [{"id": str(i), "code": c["source"], "check": None} for i, c in enumerate(example["cells"]) if c["type"] == "code"]
    out = nb.execute(cells, sample_data=True)
    errors = {c["id"]: c["error"] for c in out["cells"] if c["error"]}
    assert not errors, errors
    assert any(c["display"] or c["stdout"] or c["images"] for c in out["cells"])


REACT_EXAMPLES = Path(__file__).resolve().parents[2] / "frontend" / "src" / "playground" / "react-examples.json"


def _react_kit_ready():
    from app.config import get_settings
    return (get_settings().react_kit / "node_modules" / "esbuild").exists()


@pytest.mark.skipif(not REACT_EXAMPLES.exists() or not _react_kit_ready(), reason="React toolkit lives in the Docker image")
@pytest.mark.parametrize("example", json.loads(REACT_EXAMPLES.read_text()) if REACT_EXAMPLES.exists() else [], ids=lambda e: e["id"])
def test_react_examples_compile(example):
    from app.grader.service import compile_react
    out = compile_react(example["code"], example["lang"], example.get("files"))
    assert out["ok"], out.get("error")
    assert "createRoot" in out["js"] or "hydrateRoot" in out["js"] or len(out["js"]) > 10_000
    if example.get("files"):
        assert ".card" in out["css"]                       # the CSS App.jsx imports comes back for the page


@pytest.mark.skipif(not _react_kit_ready(), reason="React toolkit lives in the Docker image")
def test_react_files_errors_point_at_their_file_and_bad_names_are_refused():
    from app.grader.service import ProjectFileError, compile_react
    out = compile_react("import Card from './components/Card'\nexport default () => <Card />", "jsx",
                        [{"name": "components/Card.jsx", "content": "export default function Card() { return <div>{ }</div }"}])
    assert not out["ok"] and "components/Card.jsx:1:" in out["error"]
    for name in ("App.jsx", "node_modules/x.js", "../x.jsx", "a.py"):
        with pytest.raises(ProjectFileError):
            compile_react("export default () => null", "jsx", [{"name": name, "content": ""}])


def test_react_preview_page_carries_the_css_but_cannot_break_out_of_it():
    from app import react_preview
    pid = react_preview.save("console.log(1)", "body{color:red}</STYLE><script>alert(1)</script>")
    page = react_preview.load(pid)[0]
    assert "body{color:red}<\\/STYLE>" in page and page.count("</style>") == 2


def test_react_preview_policy_allows_submit_events_but_not_submissions():
    from app.react_preview import csp
    policy = csp("n")
    assert "sandbox allow-scripts" in policy and "allow-forms" in policy
    assert "form-action 'none'" in policy and "connect-src 'none'" in policy and "allow-same-origin" not in policy
