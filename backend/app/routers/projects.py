"""Module projects: the brief and rubric, the in-browser project editor (check / submit), zip uploads, notebook and
HTML & CSS skills-test projects, and skipping a project. Shared helpers live in routers/learn.py."""
import base64
import re
from typing import Annotated, Any

from fastapi import APIRouter, File, HTTPException, Request, UploadFile, status
from fastapi.responses import HTMLResponse, RedirectResponse, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool

from .. import project_hints, react_preview
from ..content.loader import Module, Topic
from ..content.project_guide import project_guide
from ..content.sample_tests import build as build_sample_tests
from ..grader import notebook as nb_runner
from ..grader.live_apps import PREFIX as APP_PREFIX
from ..grader.live_apps import apps as live_apps
from ..grader.service import (
    SubmissionError,
    compile_react_project,
    grade,
)
from ..hints import build_hints, failure_counts
from ..models import ProjectSkip, ProjectSubmission, User
from ..progress import topic_progress
from ..ratelimit import limiter
from ..security import SESSION_COOKIE
from .learn import DB, CurrentUser, _block_if_viewing, _module, _module_progress, _require_enrolled, _topic, settings

router = APIRouter(prefix="/api", tags=["projects"])


# ---------------------------------------------------------------- project
def _project_module(topic: Topic, module_slug: str) -> Module:
    module = _module(topic, module_slug)
    if module.project is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module ends with a module test, not a project.")
    return module


def _hints(db: Session, user: User, topic: Topic, module: Module) -> dict[str, Any]:
    if module.project.notebook or module.project.web:     # notebook and web tasks carry their own hints
        return {}
    results = db.scalars(
        select(ProjectSubmission.results)
        .where(ProjectSubmission.user_id == user.id, ProjectSubmission.topic_slug == topic.slug, ProjectSubmission.module_slug == module.slug)
        .order_by(ProjectSubmission.created_at.desc())
        .limit(100)
    ).all()
    return build_hints(module, topic.slug, failure_counts(results))


def _public_criteria(module: Module) -> list[dict[str, Any]]:
    return [
        {"id": c["id"], "title": c["title"], "points": c["points"], "category": c.get("category", c["type"]), "type": c["type"]}
        for c in module.project.criteria
    ]


def _submission_out(s: ProjectSubmission) -> dict[str, Any]:
    return {"id": s.id, "filename": s.filename, "score": s.score, "created_at": s.created_at.isoformat(), **s.results}


def _can_open(db: Session, user: User, topic_slug: str, module_slug: str) -> bool:
    """Enrolled, and the module is free or the course unlocked: only then are the starter files and sample tests
    handed out (the brief and rubric stay readable as a preview)."""
    try:
        _require_enrolled(db, user, topic_slug, module_slug)
    except HTTPException:
        return False
    return True


@router.get("/topics/{topic_slug}/modules/{module_slug}/project")
def get_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    # Readable while the module is locked (brief + rubric preview); submitting checks the lock.
    subs = db.scalars(
        select(ProjectSubmission)
        .where(ProjectSubmission.user_id == user.id, ProjectSubmission.topic_slug == topic.slug, ProjectSubmission.module_slug == module.slug)
        .order_by(ProjectSubmission.created_at.desc())
        .limit(10)
    ).all()
    p = module.project
    can_open = _can_open(db, user, topic.slug, module.slug)
    return {
        "module": {"slug": module.slug, "title": module.title, "color": module.color, "index": mp["index"]},
        "topic": {"slug": topic.slug, "title": topic.title},
        "title": p.title,
        "summary": p.summary,
        "brief": p.brief,
        "guide": project_guide(module),
        "has_sample_tests": can_open and build_sample_tests(module) is not None,
        "deliverable": p.deliverable,
        "entrypoint": p.entrypoint,
        "starter": p.starter if can_open else None,
        "starter_files": p.starter_files if can_open else {},
        "starter_locked": not can_open,
        "pass_mark": p.pass_mark,
        "criteria": _public_criteria(module),
        "status": mp["project"],
        "sections": mp["sections"],
        "submissions": [_submission_out(s) for s in subs],
        "module_locked": not mp["unlocked"],
        "hints": _hints(db, user, topic, module),
        "notebook": _public_notebook(p.notebook, subs) if p.notebook else None,
        "web": _public_web(p.web, subs) if p.web else None,
    }


@router.get("/topics/{topic_slug}/modules/{module_slug}/project/sample-tests")
def sample_tests(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> Response:
    """A zip of sample tests (the first test of every hidden check, plus how to run them) — see content/sample_tests.py."""
    _require_enrolled(db, user, topic_slug, module_slug)
    module = _project_module(_topic(topic_slug), module_slug)
    built = build_sample_tests(module)
    if built is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project's checks run in the browser — there are no sample tests to download.")
    name, data = built
    return Response(data, media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{name}"'})


@router.get("/topics/{topic_slug}/modules/{module_slug}/project/starter")
def starter_zip(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> Response:
    """The whole starter project — the entry file and every starter file at its path — as one .zip."""
    _require_enrolled(db, user, topic_slug, module_slug)
    import io
    import zipfile

    module = _project_module(_topic(topic_slug), module_slug)
    project = module.project
    files = {**(project.starter_files or {}), **({project.entrypoint: project.starter} if project.starter else {})}
    if not files:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This project has no starter code.")
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, content in sorted(files.items()):
            zf.writestr(f"{module_slug}/{path}", content or "")
    name = f"{module_slug}-starter.zip"
    return Response(buf.getvalue(), media_type="application/zip", headers={"Content-Disposition": f'attachment; filename="{name}"'})


def _public_notebook(notebook: dict[str, Any], subs: list[ProjectSubmission]) -> dict[str, Any]:
    """Notebook cells without the hidden checks; solutions only once the learner has submitted at least once.
    `answers` restores the learner's latest submitted code."""
    cells = []
    for c in notebook["cells"]:
        if c["type"] == "task":
            cells.append({k: c[k] for k in ("id", "type", "title", "points", "prompt", "starter", "hint")})
        else:
            cells.append(c)
    latest = subs[0].results.get("answers", {}) if subs else {}
    solutions = {c["id"]: c["solution"] for c in notebook["cells"] if c["type"] == "task" and c["solution"]} if subs else {}
    files = [{"name": name, "content": text} for name, text in notebook.get("files", {}).items()]     # for Visualize
    return {"intro": notebook["intro"], "cells": cells, "answers": latest, "solutions": solutions, "files": files}


def _public_web(web: dict[str, Any], subs: list[ProjectSubmission]) -> dict[str, Any]:
    """The HTML & CSS skills test: tasks with their checks (they run in the learner's browser), the latest submitted
    answers, and the reference solutions once the learner has submitted at least once."""
    tasks = [{k: t[k] for k in ("id", "title", "points", "prompt", "html", "css", "hint", "checks")} for t in web["tasks"]]
    latest = subs[0].results.get("answers", {}) if subs else {}
    solutions = {t["id"]: {"html": t["solution_html"], "css": t["solution_css"]} for t in web["tasks"]} if subs else {}
    return {"intro": web["intro"], "tasks": tasks, "answers": latest, "solutions": solutions}


class WebAnswer(BaseModel):
    html: str = Field(default="", max_length=60_000)
    css: str = Field(default="", max_length=60_000)


class WebResult(BaseModel):
    passed: list[bool] = Field(default_factory=list, max_length=60)     # one per check, in order
    messages: list[str] = Field(default_factory=list, max_length=60)


class WebSubmitIn(BaseModel):
    answers: dict[str, WebAnswer] = Field(default_factory=dict, max_length=30)
    results: dict[str, WebResult] = Field(default_factory=dict, max_length=30)


def grade_web(project: Any, body: WebSubmitIn) -> dict[str, Any]:
    """Score an HTML & CSS skills test from the checks the browser ran: each task earns its points in proportion to
    the checks that passed. A task left at its starter code earns nothing."""
    by_id = {t["id"]: t for t in project.web["tasks"]}
    results, score = [], 0
    for c in project.criteria:
        task = by_id[c["id"]]
        answer = body.answers.get(c["id"])
        r = body.results.get(c["id"])
        n = len(task["checks"])
        untouched = answer is None or (answer.html.strip() == task["html"].strip() and answer.css.strip() == task["css"].strip())
        passed = [bool(x) for x in (r.passed if r else [])][:n] if not untouched else []
        ok_count = sum(passed) if len(passed) == n else 0
        points = int(c["points"])
        earned = round(points * ok_count / n)
        score += earned
        failing = [task["checks"][i]["message"] for i in range(n) if i >= len(passed) or not passed[i]]
        msg = None if ok_count == n else ("You haven't changed the starter code yet." if untouched
                                         else f"{ok_count}/{n} checks pass — " + "; ".join(failing[:3]))
        results.append({"id": c["id"], "title": c["title"], "category": "web", "points": points, "earned": earned,
                        "passed": ok_count == n, "message": msg, "hint": None if ok_count == n else c.get("hint")})
    return {"score": score, "passed": score >= project.pass_mark, "pass_mark": project.pass_mark, "criteria": results,
            "import_error": None, "files": [],
            "answers": {k: v.model_dump() for k, v in body.answers.items() if k in by_id}}


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/web/submit")
def submit_web(topic_slug: str, module_slug: str, body: WebSubmitIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Save an HTML & CSS skills test: the browser runs each task's checks against the learner's page (real layout and
    computed styles need a browser) and sends the answers with the results; the score is worked out here."""
    _block_if_viewing(db, user, topic_slug, module_slug)
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if not module.project.web:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module's project isn't an HTML & CSS skills test.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the skills test.")
    limiter.hit(f"websubmit:{user.id}", 30, 3600, "You've submitted 30 times in the last hour")
    return _save_submission(db, user, topic, module, mp, "web", grade_web(module.project, body))


class NotebookIn(BaseModel):
    answers: dict[str, str] = Field(default_factory=dict, max_length=60)
    upto: str | None = Field(default=None, max_length=40)


def _notebook_project(db: Session, user: User, topic_slug: str, module_slug: str, body: NotebookIn) -> tuple[Topic, Module, dict]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if not module.project.notebook:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "This module's project isn't a notebook.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the notebook.")
    if any(len(code) > 20000 for code in body.answers.values()):
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "A cell is too long (20,000 characters max).")
    limiter.hit(f"notebook:{user.id}", 40, 60, "You've run notebook cells 40 times in the last minute")
    return topic, module, mp


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/notebook/run")
def run_notebook(topic_slug: str, module_slug: str, body: NotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Run the notebook up to a cell (practice — nothing is saved). Task cells report their check result."""
    _, module, _ = _notebook_project(db, user, topic_slug, module_slug, body)
    return nb_runner.run_upto(module.project.notebook, body.answers, body.upto)


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/notebook/submit")
def submit_notebook(topic_slug: str, module_slug: str, body: NotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Run the whole notebook, score the tasks and save the result as a project submission."""
    _block_if_viewing(db, user, topic_slug, module_slug)
    topic, module, mp = _notebook_project(db, user, topic_slug, module_slug, body)
    result = nb_runner.grade_notebook(module.project, body.answers)
    task_ids = {c["id"] for c in module.project.criteria}
    result["answers"] = {k: v for k, v in body.answers.items() if k in task_ids}
    for cell in result.get("cells", []):          # plots are shown while running, not stored with the submission
        cell.pop("images", None)
    return _save_submission(db, user, topic, module, mp, "notebook", result)


class CodeFilesIn(BaseModel):
    """A project written in the browser editor: {relative path: file content}."""
    files: dict[str, str] = Field(min_length=1, max_length=60)


# relative paths like app/main.py, Dockerfile or .github/workflows/ci.yml — no "." / ".." parts (checked below)
CODE_PATH = re.compile(r"^[A-Za-z0-9_.][A-Za-z0-9_.\-]*(/[A-Za-z0-9_.][A-Za-z0-9_.\-]*)*$")


def clean_files(entrypoint: str, files: dict[str, str]) -> dict[str, str]:
    """Editor files with safe relative paths and sane sizes (SubmissionError otherwise)."""
    total = 0
    clean: dict[str, str] = {}
    for path, content in files.items():
        path = path.strip()
        if not CODE_PATH.match(path) or {".", ".."} & set(path.split("/")) or len(path) > 200:
            raise SubmissionError(f"“{path}” isn't a valid file path — use letters, digits, dots, dashes and / only.")
        if len(content) > 300_000:
            raise SubmissionError(f"`{path}` is too large (300 KB max per file).")
        total += len(content)
        clean[path] = content
    if total > 2_000_000:
        raise SubmissionError("Your files are too large altogether (2 MB max).")
    if not clean.get(entrypoint, "").strip():
        raise SubmissionError(f"`{entrypoint}` is empty — write your solution in it first.")
    return clean


def files_to_zip(entrypoint: str, files: dict[str, str]) -> bytes:
    """Pack editor files into the same .zip an upload would be, so they're graded exactly like an upload."""
    import io
    import zipfile

    clean = clean_files(entrypoint, files)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path, content in sorted(clean.items()):
            zf.writestr(path, content)
    return buf.getvalue()


def _grade_editor(topic_slug: str, module_slug: str, body: CodeFilesIn, db: Session, user: User) -> tuple[Topic, Module, dict, dict]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if module.project.notebook or module.project.web:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This project is completed in its own editor on the project page.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    try:
        result = grade(module.project, "editor.zip", files_to_zip(module.project.entrypoint, body.files))
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    return topic, module, mp, result


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/check")
def check_project_code(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Practice run of the grader on code written in the browser: every criterion is checked, nothing is saved."""
    limiter.hit(f"project-check:{user.id}", 30, 600, "You've checked your project 30 times in 10 minutes")
    _, _, _, result = _grade_editor(topic_slug, module_slug, body, db, user)
    return {**result, "practice": True}


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/submit-code")
def submit_project_code(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Submit code written (or pasted) in the browser editor — graded and saved exactly like an uploaded file."""
    _block_if_viewing(db, user, topic_slug, module_slug)
    limiter.hit(f"project-submit:{user.id}", 30, 600, "You've submitted this project 30 times in 10 minutes")
    topic, module, mp, result = _grade_editor(topic_slug, module_slug, body, db, user)
    return _save_submission(db, user, topic, module, mp, "editor", result)


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/submit")
def submit_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser, file: Annotated[UploadFile, File()]) -> dict[str, Any]:
    _block_if_viewing(db, user, topic_slug, module_slug)
    limiter.hit(f"project-submit:{user.id}", 30, 600, "You've submitted this project 30 times in 10 minutes")
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    if module.project.notebook or module.project.web:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "This project is completed in the browser, not uploaded.")
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File too large (2 MB max)")
    filename = file.filename or "upload"
    try:
        result = grade(module.project, filename, data)
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc

    return _save_submission(db, user, topic, module, mp, filename, result)


def _save_submission(db: Session, user: User, topic: Topic, module: Module, mp: dict, filename: str, result: dict) -> dict[str, Any]:
    module_slug = module.slug
    was_complete = mp["completed"]
    sub = ProjectSubmission(user_id=user.id, topic_slug=topic.slug, module_slug=module.slug, filename=filename, score=result["score"], results=result)
    db.add(sub)
    db.commit()
    db.refresh(sub)

    progress = topic_progress(db, user, topic)
    mp_after = _module_progress(progress, module_slug)
    idx = mp_after["index"]
    next_module = topic.modules[idx].slug if idx < len(topic.modules) else None
    return {
        **_submission_out(sub),
        "module_completed": mp_after["completed"],
        "module_newly_completed": mp_after["completed"] and not was_complete,
        "next_module": next_module if mp_after["completed"] else None,
        "topic_completed": progress["completed"],
        "best_score": mp_after["project"]["best_score"],
        "hints": _hints(db, user, topic, module),
    }


class HintIn(BaseModel):
    criterion_id: str = Field(max_length=100)
    level: int = Field(ge=1, le=project_hints.LEVELS)
    files: dict[str, str] = Field(default_factory=dict, max_length=60)
    message: str = Field(default="", max_length=20_000)


def _hint_module(topic_slug: str, module_slug: str, db: Session, user: User) -> Module:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if module.project.notebook or module.project.web:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Notebook and HTML tasks have their hints beside each task.")
    if not _module_progress(topic_progress(db, user, topic), module_slug)["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    return module


@router.get("/topics/{topic_slug}/modules/{module_slug}/project/hints")
def project_hint_list(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """The hints this learner has bought for this project, what the next ones cost, and their XP to spend."""
    module = _project_module(_topic(topic_slug), module_slug)
    if module.project.notebook or module.project.web:
        return {"available": False}                       # their tasks carry their own hints
    _hint_module(topic_slug, module_slug, db, user)
    return {"available": True, **project_hints.summary(db, user, topic_slug, module_slug)}


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/hint")
def project_hint_buy(topic_slug: str, module_slug: str, body: HintIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Buy the next hint for one failing check with XP. With the Claude API on, it is written from the learner's code."""
    module = _hint_module(topic_slug, module_slug, db, user)
    try:
        files = clean_files(module.project.entrypoint, body.files) if body.files else {}
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    s = settings
    limiter.hit(f"hint:{user.id}", 30, 3600, "You've asked for 30 hints in the last hour")
    if project_hints.explain.enabled():
        limiter.hit(f"explain:{user.id}", s.explain_per_user_per_hour, 3600,
                    f"You've asked for {s.explain_per_user_per_hour} explanations and hints in the last hour")
        limiter.hit("explain:site", s.explain_per_site_per_day, 86400, "The site has used up today's hints")
    return project_hints.buy(db, user, topic_slug, module, body.criterion_id, body.level, files, body.message)


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/skip")
def skip_project(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Do this module's project later: once every quiz is passed, the next module unlocks without it.
    The project stays open — passing it later completes the module and clears the deferral."""
    _block_if_viewing(db, user, topic_slug, module_slug)
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module before skipping its project.")
    if mp["project"]["passed"]:
        raise HTTPException(status.HTTP_409_CONFLICT, "This project is already passed.")
    exists = db.scalar(select(ProjectSkip).where(
        ProjectSkip.user_id == user.id, ProjectSkip.topic_slug == topic.slug, ProjectSkip.module_slug == module.slug))
    if not exists:
        db.add(ProjectSkip(user_id=user.id, topic_slug=topic.slug, module_slug=module.slug))
        db.commit()
    idx = mp["index"]
    return {
        "skipped": True,
        "next_module": topic.modules[idx].slug if idx < len(topic.modules) else None,
        "status": _module_progress(topic_progress(db, user, topic), module_slug)["project"],
    }


# ---- Live web app: run the project's FastAPI app and open it in a browser tab (/docs, /redoc, your routes) ----

def _app_project(topic_slug: str, module_slug: str, db: Session, user: User) -> tuple[Module, str]:
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if module.project.notebook or module.project.web or not module.project.entrypoint.endswith(".py"):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only Python web-app projects can be opened in the browser.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    return module, f"{topic_slug}/{module_slug}"


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/app")
def start_project_app(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """(Re)start the project's web app with the editor's files → the URL to open it at (its /docs too)."""
    limiter.hit(f"project-app:{user.id}", 40, 600, "You've started your app 40 times in 10 minutes")
    module, key = _app_project(topic_slug, module_slug, db, user)
    try:
        files = clean_files(module.project.entrypoint, body.files)
        return live_apps.start(user.id, key, module.project.entrypoint, files)
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


@router.post("/topics/{topic_slug}/modules/{module_slug}/project/preview")
def preview_react_project(topic_slug: str, module_slug: str, body: CodeFilesIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """A React project (.jsx / .tsx) built for the browser → a preview to open in a new tab (/api/preview/<id>):
    the main file's default export, or every component it exports."""
    limiter.hit(f"react:{user.id}", 60, 60, "The React preview has rebuilt 60 times in the last minute")
    topic = _topic(topic_slug)
    module = _project_module(topic, module_slug)
    if not module.project.entrypoint.endswith((".jsx", ".tsx")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Only React projects (.jsx / .tsx) have a browser preview.")
    mp = _module_progress(topic_progress(db, user, topic), module_slug)
    if not mp["project"]["unlocked"]:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Pass every section quiz in this module to unlock the project.")
    try:
        result = compile_react_project(module.project.entrypoint, clean_files(module.project.entrypoint, body.files))
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc
    if not result["ok"]:
        return {"ok": False, "error": result["error"]}
    return {"ok": True, "preview_id": react_preview.save(result["js"], result["css"])}


@router.get("/topics/{topic_slug}/modules/{module_slug}/project/app")
def project_app_status(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Is the app running? Its URL and the latest of what it printed (print(), logging, tracebacks)."""
    _, key = _app_project(topic_slug, module_slug, db, user)
    return live_apps.status(user.id, key)


@router.delete("/topics/{topic_slug}/modules/{module_slug}/project/app")
def stop_project_app(topic_slug: str, module_slug: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    _, key = _app_project(topic_slug, module_slug, db, user)
    return {"stopped": live_apps.stop(user.id, key)}


# Request headers that belong to this hop, not to the learner's app
_DROP_REQUEST = {"host", "connection", "content-length", "accept-encoding", "x-forwarded-for", "x-forwarded-proto",
                 "x-real-ip", "keep-alive", "upgrade", "te", "transfer-encoding"}
_DROP_RESPONSE = {"content-length", "content-encoding", "transfer-encoding", "connection", "keep-alive",
                  "access-control-allow-origin", "access-control-allow-credentials"}
# The app's pages run in a sandbox: an opaque origin, so its scripts can't read this site's storage or act as the
# learner. Scripts, forms and popups work (Scalar, Swagger UI and ReDoc load from their CDN).
_APP_CSP = ("sandbox allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals "
            "allow-downloads; frame-ancestors 'self'")
_APP_HEADERS = {"Content-Security-Policy": _APP_CSP, "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer", "Cache-Control": "no-store", "Access-Control-Allow-Origin": "*"}


def _app_page(code: int, title: str, text: str) -> HTMLResponse:
    page = ("<!doctype html><meta charset=utf-8><title>SkillForge app</title>"
            "<body style='font:15px system-ui;margin:3rem auto;max-width:640px;color:#222'>"
            f"<h2>{title}</h2><p>{text}</p>")
    return HTMLResponse(page, status_code=code, headers=_APP_HEADERS)


def _without_session(cookie_header: str) -> str:
    """The browser's Cookie header minus SkillForge's own login cookie: the learner's app must never see it."""
    keep = [c.strip() for c in cookie_header.split(";") if c.strip() and c.strip().split("=", 1)[0] != SESSION_COOKIE]
    return "; ".join(keep)


def _app_cookies(value: str, prefix: str) -> list[str]:
    """One Set-Cookie of the learner's app → the ones the browser gets. They stay on the app's own URL (Path → under
    the app, Domain dropped).

    The app's tab has an opaque origin (_APP_CSP), so to the browser every form it sends comes from another site, and
    SameSite=Lax cookies (Django's default) would be left out: no form with a CSRF token and no login could work. So
    each cookie is sent without SameSite, and again as SameSite=None; Secure. The second one replaces the first
    wherever the browser takes it (https and localhost); on plain http it's refused and the first one stays."""
    parts = [p.strip() for p in value.split(";")]
    names = [p.split("=", 1)[0].strip().lower() for p in parts]
    kept = [p for i, (p, n) in enumerate(zip(parts, names, strict=True)) if i == 0 or n not in ("path", "domain", "samesite", "secure")]
    plain = "; ".join(kept) + f"; Path={prefix}/"
    cross_site = plain + "; SameSite=None; Secure"
    return [cross_site] if "secure" in names[1:] else [plain, cross_site]


@router.get(APP_PREFIX.removeprefix("/api") + "{token}", include_in_schema=False)
def project_app_root(token: str) -> Response:
    return RedirectResponse(f"{APP_PREFIX}{token}/", status_code=307)


@router.api_route(APP_PREFIX.removeprefix("/api") + "{token}/{path:path}", include_in_schema=False,
                  methods=["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"])
async def project_app_proxy(token: str, path: str, request: Request) -> Response:
    """Pass one browser request to the learner's running app and its answer back. No login: the token in the URL
    is unguessable and only its owner gets it (a new browser tab can't send the app's login header)."""
    if request.method == "OPTIONS" and "access-control-request-method" in request.headers:     # CORS preflight
        return Response(status_code=204, headers={**_APP_HEADERS, "Access-Control-Allow-Methods": "*",
                        "Access-Control-Allow-Headers": request.headers.get("access-control-request-headers", "*"),
                        "Access-Control-Max-Age": "600"})
    limiter.hit(f"project-app-req:{token}", 600, 60, "Your app has had 600 requests in the last minute")
    if live_apps.get(token) is None:
        return _app_page(404, "This app isn't running",
                         "It stops after 15 idle minutes, or when you start another project's app. Go back to the "
                         "project and press <b>Run</b> to start it again, then refresh this tab.")
    prefix = APP_PREFIX + token
    raw = request.scope.get("raw_path", b"").decode("latin-1") or request.url.path
    query = request.scope.get("query_string", b"").decode("latin-1")
    origin = f"{request.url.scheme}://{request.headers.get('host', 'localhost')}"
    msg = {
        "method": request.method,
        "url": origin + raw + (f"?{query}" if query else ""),
        "headers": [[k, _without_session(v) if k == "cookie" else v] for k, v in request.headers.items()
                    if k not in _DROP_REQUEST and not (k == "cookie" and not _without_session(v))],
        "body": base64.b64encode(await request.body()).decode(),
    }
    reply = await run_in_threadpool(live_apps.forward, token, msg)
    if reply is None:
        return _app_page(502, "Your app stopped", "Press <b>Run</b> on the project page to start it again.")
    if reply.get("timeout"):
        return _app_page(504, "Your app took too long to answer",
                         "It didn't reply within 20 seconds, so it was stopped — is there an infinite loop or a "
                         "blocking call? Fix it, press <b>Run</b> again and refresh this tab.")
    resp = Response(content=base64.b64decode(reply.get("body") or ""), status_code=int(reply.get("status", 500)))
    for k, v in reply.get("headers", []):
        lk = k.lower()
        if lk in _DROP_RESPONSE or lk in ("content-security-policy", "x-frame-options"):
            continue
        for value in (_app_cookies(v, prefix) if lk == "set-cookie" else [v]):
            resp.headers.append(k, value)
    for k, v in _APP_HEADERS.items():
        resp.headers[k] = v
    return resp
