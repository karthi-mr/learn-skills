"""Course content registry.

Content lives on disk as YAML so new topics can be added without touching code:

    content/topics/<topic-slug>/topic.yaml
    content/topics/<topic-slug>/modules/01-<anything>.yaml
    content/topics/<topic-slug>/modules/02-<anything>.yaml

Modules are ordered by filename. Each module holds its sections (lesson markdown +
quiz) and ends with either a project with machine-checkable grading criteria or a module test
(`test:` — a longer scenario quiz) for topics where uploading code doesn't fit.
"""

from __future__ import annotations

import hashlib
import logging
import re
import random
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

log = logging.getLogger(__name__)


@dataclass
class Question:
    q: str
    options: list[str]
    answer: int
    explain: str = ""
    code: str | None = None
    code_lang: str | None = None        # highlighting for `code` (default: python)
    working: str | None = None          # optional step-by-step solution (markdown), shown on request after answering


@dataclass
class Section:
    slug: str
    title: str
    summary: str
    minutes: int
    content: str
    quiz: list[Question]
    problems: list[dict] = field(default_factory=list)


@dataclass
class Project:
    title: str
    summary: str
    brief: str
    deliverable: str
    entrypoint: str
    pass_mark: int
    criteria: list[dict[str, Any]]
    starter: str | None = None
    starter_files: dict[str, str] = field(default_factory=dict)
    notebook: dict[str, Any] | None = None     # a Jupyter-style notebook instead of an upload (see grader/notebook.py)
    web: dict[str, Any] | None = None          # an HTML & CSS skills test: tasks checked in the browser (see _web)


@dataclass
class ModuleTest:
    """End-of-module knowledge test used instead of a project."""
    title: str
    summary: str
    intro: str                  # markdown shown above the questions (e.g. the dataset every question uses)
    pass_mark: int              # percent of questions to get right
    questions: list[Question]


@dataclass
class Module:
    slug: str
    title: str
    subtitle: str
    description: str
    icon: str
    color: str
    sections: list[Section]
    project: Project | None
    outcomes: list[str] = field(default_factory=list)
    test: ModuleTest | None = None


@dataclass
class Topic:
    slug: str
    title: str
    tagline: str
    description: str
    icon: str
    gradient: list[str]
    level: str
    modules: list[Module]
    order: int = 100
    tags: list[str] = field(default_factory=list)
    playground: dict[str, str] | None = None      # e.g. {"path": "/sql-playground", "label": "Open the SQL Playground"}
    further_reading: list[dict[str, str]] = field(default_factory=list)   # [{title, url}] — official docs, shown under lessons

    def module(self, slug: str) -> Module | None:
        return next((m for m in self.modules if m.slug == slug), None)


class ContentError(ValueError):
    pass


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open(encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ContentError(f"{path} must contain a mapping")
    return data


def _shuffle_options(question: Question, key: str) -> None:
    """Shuffle answer options in a stable way (same order on every load), so the correct answer isn't
    always in the position the author happened to write it. Opt out per question with `shuffle: false`."""
    seed = int.from_bytes(hashlib.sha256(key.encode()).digest()[:8], "big")
    order = list(range(len(question.options)))
    random.Random(seed).shuffle(order)
    question.options = [question.options[j] for j in order]
    question.answer = order.index(question.answer)


def _parse_module(path: Path, default_pass_mark: int) -> Module:
    return parse_module_dict(_load_yaml(path), path, default_pass_mark)


def parse_module_dict(raw: dict[str, Any], path: Path, default_pass_mark: int) -> Module:
    """One module from its YAML mapping; `path` names it in error messages (and seeds the stable option shuffle)."""
    def questions(items: list[dict], where: str) -> list[Question]:
        out = []
        for i, q in enumerate(items):
            question = Question(
                q=str(q["q"]),
                options=[str(o) for o in q["options"]],
                answer=int(q["answer"]),
                explain=str(q.get("explain", "")),
                code=q.get("code"),
                code_lang=q.get("code_lang"),
                working=(str(q["working"]).strip() or None) if q.get("working") else None,
            )
            if not 0 <= question.answer < len(question.options):
                raise ContentError(f"{path.name}:{where} question {i + 1} has an invalid answer index")
            if q.get("shuffle", True):
                _shuffle_options(question, f"{path.name}:{where}:{i}:{question.q}")
            out.append(question)
        return out

    sections: list[Section] = []
    for s in raw.get("sections", []):
        quiz = questions(s.get("quiz", []), s["slug"])
        sections.append(
            Section(
                slug=s["slug"],
                title=s["title"],
                summary=s.get("summary", ""),
                minutes=int(s.get("minutes", 10)),
                content=s.get("content", ""),
                quiz=quiz,
                problems=[
                    {"slug": pr["slug"], "title": pr.get("title", pr["slug"].replace("-", " ").title()),
                     "difficulty": pr.get("difficulty", "Medium"), "hint": pr.get("hint", "")}
                    for pr in s.get("problems", [])
                ],
            )
        )

    if ("project" in raw) == ("test" in raw):
        raise ContentError(f"{path.name}: a module needs exactly one of `project:` or `test:`")
    test = None
    if "test" in raw:
        t = raw["test"]
        test = ModuleTest(
            title=t.get("title", "Module test"),
            summary=t.get("summary", ""),
            intro=t.get("intro", ""),
            pass_mark=int(t.get("pass_mark", 70)),
            questions=questions(t["questions"], "test"),
        )
        if not test.questions:
            raise ContentError(f"{path.name}: the module test has no questions")
    return _module(raw, sections, test, path, default_pass_mark)


def _as_text(item: Any) -> str:
    """An unquoted list item like `- Do X: a, b` parses as the mapping {"Do X": "a, b"}; turn it back into text
    (the frontend renders outcomes as strings, and an object there crashes the whole page)."""
    if isinstance(item, dict):
        return "; ".join(f"{k}: {v}" for k, v in item.items())
    return str(item)


def _module(raw: dict[str, Any],sections: list[Section], test: ModuleTest | None, path: Path, default_pass_mark: int) -> Module:
    project = None
    if test is None:
        project = _project(raw, path, default_pass_mark)
    return Module(
        slug=raw["slug"],
        title=raw["title"],
        subtitle=raw.get("subtitle", ""),
        description=raw.get("description", ""),
        icon=raw.get("icon", "book"),
        color=raw.get("color", "#7c5cff"),
        sections=sections,
        project=project,
        outcomes=[_as_text(o) for o in raw.get("outcomes", [])],
        test=test,
    )


def _notebook(nb: dict[str, Any], path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """Normalise notebook cells and derive the rubric (one criterion per task cell).

    data: [homes.csv]           # files in the topic's data/ folder; the cells read them as data/homes.csv
    cells:
      - markdown: "text"
      - code: "setup code (runnable, read-only)"
      - task: t1            # id
        title: "…"
        points: 20
        prompt: "markdown"
        starter: "code shown in the editor"
        hint: "…"
        check: "hidden assertions run after the learner's cell"
        solution: "reference answer (revealed after a first submission; verified by tests)"
    """
    cells, criteria, ids = [], [], set()
    for i, c in enumerate(nb.get("cells", [])):
        if "markdown" in c:
            cells.append({"id": f"m{i}", "type": "markdown", "text": str(c["markdown"])})
        elif "code" in c:
            cells.append({"id": f"c{i}", "type": "code", "code": str(c["code"]).rstrip()})
        elif "task" in c:
            tid = str(c["task"])
            if tid in ids or not c.get("check"):
                raise ContentError(f"{path.name}: notebook task {tid!r} is duplicated or has no check")
            ids.add(tid)
            cells.append({"id": tid, "type": "task", "title": str(c["title"]), "points": int(c["points"]),
                          "prompt": str(c.get("prompt", "")), "starter": str(c.get("starter", "")).rstrip(),
                          "hint": str(c.get("hint", "")), "check": str(c["check"]),
                          "solution": str(c.get("solution", "")).rstrip()})
            criteria.append({"id": tid, "title": str(c["title"]), "points": int(c["points"]), "type": "notebook",
                             "category": "notebook", "hint": str(c.get("hint", ""))})
        else:
            raise ContentError(f"{path.name}: notebook cell {i + 1} must be markdown, code or task")
    isolation = str(nb.get("isolation", "separate"))
    if isolation not in ("separate", "in-process"):
        raise ContentError(f"{path.name}: notebook isolation must be 'separate' or 'in-process'")
    files = {}
    for name in nb.get("data") or []:
        source = path.parent.parent / "data" / str(name)
        if not re.fullmatch(r"[\w-]+\.csv", str(name)) or not source.is_file():
            raise ContentError(f"{path.name}: notebook data file {name!r} isn't in the topic's data folder")
        files[f"data/{name}"] = source.read_text(encoding="utf-8")
    return {"intro": str(nb.get("intro", "")), "cells": cells, "isolation": isolation, "files": files}, criteria


CHECK_RE = re.compile(r"^(?:@(\d{3,4})\s+)?(.+?)\s+::\s+(.+)$")


def parse_check(line: str, where: str) -> dict[str, Any]:
    """One check of an HTML & CSS task: `[@width] <JavaScript expression> :: <message shown when it fails>`.
    The expression runs in the learner's page (helpers: count, css, rect, text, attr… — see app/web_runner.py)."""
    m = CHECK_RE.match(line.strip())
    if not m:
        raise ContentError(f"{where}: a check must look like `expression :: message` (got {line!r})")
    width = int(m.group(1)) if m.group(1) else None
    if width is not None and not 280 <= width <= 1920:
        raise ContentError(f"{where}: check width {width} is out of range (280–1920)")
    return {"test": m.group(2).strip(), "message": m.group(3).strip(), "width": width}


def _web(web: dict[str, Any], path: Path) -> tuple[dict[str, Any], list[dict[str, Any]]]:
    """An HTML & CSS skills test: tasks the learner solves in an editor with a live preview.

    web:
      intro: "markdown"
      tasks:
        - id: t1
          title: "…"
          points: 20
          prompt: "markdown"
          html: "starter HTML"        css: "starter CSS"
          hint: "…"
          checks: ["count('li') >= 3 :: Add at least three items", "@375 rect('nav').height < 80 :: …"]
          solution_html: "…"          solution_css: "…"   (revealed after a first submission; verified by a test)
    """
    tasks, criteria, ids = [], [], set()
    for i, t in enumerate(web.get("tasks", [])):
        tid = str(t.get("id") or "")
        where = f"{path.name}: web task {tid or i + 1}"
        if not tid or tid in ids:
            raise ContentError(f"{where} has a missing or duplicate id")
        ids.add(tid)
        checks = [parse_check(str(c), where) for c in t.get("checks") or []]
        if not checks:
            raise ContentError(f"{where} has no checks")
        if not (t.get("solution_html") or t.get("solution_css")):
            raise ContentError(f"{where} has no solution")
        tasks.append({"id": tid, "title": str(t["title"]), "points": int(t["points"]), "prompt": str(t.get("prompt", "")),
                      "html": str(t.get("html", "")), "css": str(t.get("css", "")), "hint": str(t.get("hint", "")),
                      "checks": checks, "solution_html": str(t.get("solution_html", "")), "solution_css": str(t.get("solution_css", ""))})
        criteria.append({"id": tid, "title": str(t["title"]), "points": int(t["points"]), "type": "web",
                         "category": "web", "hint": str(t.get("hint", ""))})
    if not tasks:
        raise ContentError(f"{path.name}: a web project needs tasks")
    return {"intro": str(web.get("intro", "")), "tasks": tasks}, criteria


def _reading(raw: Any, path: Path) -> list[dict[str, str]]:
    """A topic's further reading: [{title, url}] with https links only."""
    out = []
    for item in raw or []:
        if not isinstance(item, dict) or not str(item.get("title", "")).strip() or not str(item.get("url", "")).startswith("https://"):
            raise ValueError(f"{path}: further_reading entries need a title and an https:// url ({item!r})")
        out.append({"title": str(item["title"]).strip(), "url": str(item["url"]).strip()})
    return out


def _project(raw: dict[str, Any], path: Path, default_pass_mark: int) -> Project:
    p = raw["project"]
    notebook = web = None
    if "notebook" in p:
        notebook, criteria = _notebook(p["notebook"], path)
    elif "web" in p:
        web, criteria = _web(p["web"], path)
    else:
        criteria = p.get("criteria", [])
    total = sum(int(c.get("points", 0)) for c in criteria)
    if total != 100:
        raise ContentError(f"{path.name}: project criteria must sum to 100 points (got {total})")
    return Project(
        title=p["title"],
        summary=p.get("summary", ""),
        brief=p.get("brief", ""),
        deliverable=p.get("deliverable", "Complete the notebook" if notebook else "Complete the tasks in the browser" if web else "Upload main.py"),
        entrypoint=p.get("entrypoint", "main.py"),
        pass_mark=int(p.get("pass_mark", default_pass_mark)),
        criteria=criteria,
        starter=p.get("starter"),
        starter_files=p.get("starter_files") or {},
        notebook=notebook,
        web=web,
    )


def topic_from_dict(meta: dict[str, Any], modules: list[Module], path: Path) -> Topic:
    return Topic(
        slug=meta["slug"],
        title=meta["title"],
        tagline=meta.get("tagline", ""),
        description=meta.get("description", ""),
        icon=meta.get("icon", "book"),
        gradient=meta.get("gradient", ["#7c5cff", "#00d4ff"]),
        level=meta.get("level", "Beginner → Advanced"),
        modules=modules,
        order=int(meta.get("order", 100)),
        tags=[_as_text(t) for t in meta.get("tags", [])],
        playground=meta.get("playground"),
        further_reading=_reading(meta.get("further_reading"), path),
    )


def parse_course_dict(data: dict[str, Any], default_pass_mark: int = 70) -> Topic:
    """A whole course from one mapping — the topic fields plus `modules: [...]` (courses built in the app)."""
    where = Path(f"{data.get('slug', 'course')}/topic")
    modules = [parse_module_dict(m, Path(f"{data.get('slug', 'course')}/{i + 1:02d}-{m.get('slug', 'module')}.yaml"), default_pass_mark)
               for i, m in enumerate(data.get("modules") or [])]
    if not modules:
        raise ContentError("A course needs at least one module")
    return topic_from_dict(data, modules, where)


class ContentRegistry:
    """Courses from the YAML files plus the published courses admins built in the app (app/custom_courses.py).
    `topics` is replaced by a new dict on every change — caches elsewhere key on id(registry.topics)."""

    def __init__(self) -> None:
        self.topics: dict[str, Topic] = {}
        self.file_topics: dict[str, Topic] = {}
        self.custom_topics: dict[str, Topic] = {}

    def _combine(self) -> None:
        merged = {**self.custom_topics, **self.file_topics}       # a file course wins a slug clash
        self.topics = dict(sorted(merged.items(), key=lambda kv: kv[1].order))

    def set_custom(self, topics: dict[str, Topic]) -> None:
        self.custom_topics = dict(topics)
        self._combine()

    def is_custom(self, slug: str) -> bool:
        return slug in self.custom_topics and slug not in self.file_topics

    def load(self, root: Path, default_pass_mark: int = 70) -> None:
        topics: dict[str, Topic] = {}
        if not root.exists():
            log.warning("Content directory %s does not exist", root)
        for topic_dir in sorted(p for p in root.iterdir() if p.is_dir()) if root.exists() else []:
            meta_path = topic_dir / "topic.yaml"
            if not meta_path.exists():
                continue
            meta = _load_yaml(meta_path)
            modules = [
                _parse_module(mp, default_pass_mark)
                for mp in sorted((topic_dir / "modules").glob("*.yaml"))
            ]
            topic = topic_from_dict(meta, modules, meta_path)
            topics[topic.slug] = topic
            log.info("Loaded topic %s with %d modules", topic.slug, len(modules))
        self.file_topics = topics
        self._combine()

    def topic(self, slug: str) -> Topic | None:
        return self.topics.get(slug)


registry = ContentRegistry()
