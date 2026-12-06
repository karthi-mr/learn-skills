"""Projects written in the browser editor: files are packed into the same .zip an upload would be and graded the same
way — Check runs the grader without saving, Submit saves a submission."""
from pathlib import Path

import pytest
from _paths import NO_REFERENCE, REFERENCE_SOLUTIONS
from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.grader.service import SubmissionError, grade
from app.models import ProjectSubmission, QuizAttempt, User
from app.routers.projects import CodeFilesIn, check_project_code, files_to_zip, submit_project_code

REF = REFERENCE_SOLUTIONS or Path("reference_solutions")


@pytest.fixture(scope="module")
def python_m1():
    registry.load(get_settings().content_dir)
    topic = registry.topic("python")
    return topic, topic.modules[0]


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as s:
        yield s


def _solution(topic, module) -> dict[str, str]:
    """Every file of the reference solution (projects are multi-file), by its path in the project."""
    if REFERENCE_SOLUTIONS is None:
        pytest.skip(NO_REFERENCE)
    folder = next(p for p in (REF / topic.slug).iterdir() if p.name.endswith(module.slug))
    return {p.relative_to(folder).as_posix(): p.read_text(encoding="utf-8")
            for p in sorted(folder.rglob("*")) if p.is_file() and "__pycache__" not in p.parts}


def _upload_zip(files: dict[str, str]) -> bytes:
    """The same files as a learner's .zip upload: inside one top-level folder, like a zipped project folder."""
    import io
    import zipfile

    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        for path, content in files.items():
            zf.writestr(f"project/{path}", content)
    return buf.getvalue()


def test_paths_and_sizes_are_validated():
    assert files_to_zip("main.py", {"main.py": "print(1)", "tests/test_x.py": "def test(): pass"})
    # dot-names are fine (the git-cicd capstone's starter has .github/workflows/release.yml); "." / ".." parts aren't
    assert files_to_zip("main.py", {"main.py": "print(1)", ".github/workflows/ci.yml": "on: push", ".gitignore": "*.pyc"})
    for bad in ("../evil.py", "/etc/passwd", "a/../b.py", "dir/", "we ird.py", "./x.py", "a/./b.py", "..", "."):
        with pytest.raises(SubmissionError):
            files_to_zip("main.py", {"main.py": "x = 1", bad: "x"})
    with pytest.raises(SubmissionError):
        files_to_zip("main.py", {"main.py": "   "})                  # the main file must have code
    with pytest.raises(SubmissionError):
        files_to_zip("main.py", {"other.py": "x = 1"})              # and must exist
    with pytest.raises(SubmissionError):
        files_to_zip("main.py", {"main.py": "x" * 300_001})


def test_editor_code_is_graded_like_an_upload(python_m1):
    topic, module = python_m1
    files = _solution(topic, module)
    from_editor = grade(module.project, "editor.zip", files_to_zip(module.project.entrypoint, files))
    uploaded = grade(module.project, "upload.zip", _upload_zip(files))
    assert from_editor["score"] == uploaded["score"] == 100
    starter_files = {**module.project.starter_files, module.project.entrypoint: module.project.starter}
    starter = grade(module.project, "editor.zip", files_to_zip(module.project.entrypoint, starter_files))
    assert starter["score"] < module.project.pass_mark


def test_check_saves_nothing_and_submit_saves(db, python_m1, monkeypatch):
    topic, module = python_m1
    monkeypatch.setattr("app.ratelimit.limiter.hit", lambda *a, **k: None)
    u = User(email="editor@example.com", name="Ed", password_hash="x")
    db.add(u); db.commit()
    body = CodeFilesIn(files=_solution(topic, module))

    with pytest.raises(HTTPException) as locked:                     # quizzes not passed yet → locked
        check_project_code(topic.slug, module.slug, body, db, u)
    assert locked.value.status_code == 403

    for s in module.sections:
        db.add(QuizAttempt(user_id=u.id, topic_slug=topic.slug, module_slug=module.slug, section_slug=s.slug, score=10, total=10, answers={}))
    db.commit()

    checked = check_project_code(topic.slug, module.slug, body, db, u)
    assert checked["practice"] and checked["score"] == 100
    assert db.scalars(select(ProjectSubmission)).all() == []

    saved = submit_project_code(topic.slug, module.slug, body, db, u)
    assert saved["score"] == 100 and saved["filename"] == "editor" and saved["module_completed"]
    assert len(db.scalars(select(ProjectSubmission)).all()) == 1


def test_browser_only_projects_are_refused(db, monkeypatch):
    registry.load(get_settings().content_dir)
    topic = registry.topic("html-css")
    module = topic.modules[0]
    monkeypatch.setattr("app.ratelimit.limiter.hit", lambda *a, **k: None)
    u = User(email="editor2@example.com", name="Ed", password_hash="x")
    db.add(u); db.commit()
    with pytest.raises(HTTPException) as e:
        check_project_code(topic.slug, module.slug, CodeFilesIn(files={"x.html": "<p>"}), db, u)
    assert e.value.status_code == 400
