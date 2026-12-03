"""Every module project must be achievable and must not be free:

* the reference solution scores 100/100;
* an empty submission (the starter code, or a bare FastAPI app) fails.

    cd backend && python -m pytest tests -q
"""

import io
import sys
import zipfile
from pathlib import Path

import pytest
from _paths import NO_REFERENCE, REFERENCE_SOLUTIONS

from app.config import get_settings
from app.content.loader import ContentRegistry
from app.grader.service import grade

REF = REFERENCE_SOLUTIONS or Path("reference_solutions")
pytestmark = pytest.mark.skipif(REFERENCE_SOLUTIONS is None, reason=NO_REFERENCE)

registry = ContentRegistry()
registry.load(get_settings().content_dir)
# Shell-scripting (Linux, Git) projects are graded with GNU tools and bash 5, React and TypeScript projects with the Node
# toolkit from the Docker image: run those in the container.
NEEDS_DOCKER = {
    "linux": sys.platform != "linux",
    "git-cicd": sys.platform != "linux",   # scripts run against git + GNU tools with the sandbox's git identity
    "react": not (get_settings().react_kit / "node_modules").exists(),
    "typescript": not (get_settings().react_kit / "node_modules").exists(),   # tsc + Vitest from the same toolkit
    "javascript": not (get_settings().react_kit / "node_modules").exists(),   # Vitest (+ jsdom) from the same toolkit
}
CASES = [
    pytest.param(t, m, marks=pytest.mark.skipif(NEEDS_DOCKER.get(t.slug, False), reason="run inside the Docker image"))
    for t in registry.topics.values() for m in t.modules
    # test-only modules have no project; notebook projects keep their solutions in the YAML (see test_notebooks.py)
    if m.project is not None and not m.project.notebook and not m.project.web
]


def _zip(files: dict[str, bytes]) -> bytes:
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for name, data in files.items():
            zf.writestr(f"submission/{name}", data)
    return buf.getvalue()


def _upload_for(folder: Path, entrypoint: str) -> tuple[str, bytes]:
    files = [p for p in folder.rglob("*") if p.is_file() and "__pycache__" not in p.parts]
    if "/" not in entrypoint and len(files) == 1:
        return entrypoint, files[0].read_bytes()
    return "submission.zip", _zip({str(p.relative_to(folder)): p.read_bytes() for p in files})


@pytest.mark.parametrize("topic,module", CASES, ids=lambda x: getattr(x, "slug", ""))
def test_reference_solution_scores_100(topic, module):
    folder = next(p for p in (REF / topic.slug).iterdir() if p.name.endswith(module.slug))
    filename, data = _upload_for(folder, module.project.entrypoint)
    result = grade(module.project, filename, data)
    failed = [(c["id"], c["message"]) for c in result["criteria"] if not c["passed"]]
    assert result["score"] == 100, (result.get("import_error"), failed)


@pytest.mark.parametrize("topic,module", CASES, ids=lambda x: getattr(x, "slug", ""))
def test_empty_submission_fails(topic, module):
    project = module.project
    entry = project.entrypoint
    if project.starter:
        code = project.starter.encode()
    else:
        code = b"from fastapi import FastAPI\napp = FastAPI()\n"
    if "/" in entry:
        files = {entry: code, "app/__init__.py": b""}
        files.update({k: v.encode() for k, v in project.starter_files.items()})
        result = grade(project, "x.zip", _zip(files))
    else:
        result = grade(project, entry, code)
    assert result["score"] < project.pass_mark
