"""Courses admins build in the app (Admin → Courses), stored in the custom_courses table.

The builder sends a course in the same shape as the YAML files — topic fields plus modules, each with lessons
(markdown + quiz) and an end-of-module test — so the loader parses both the same way (content/loader.py
parse_course_dict). Drafts stay private to admins; published courses are served next to the file courses.
Projects with code grading stay file-only: they need reference solutions and checks a form can't verify.
"""

import json
import logging
import re
from typing import Annotated, Any

from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from .config import get_settings
from .content.loader import ContentError, Topic, parse_course_dict, registry
from .models import CustomCourse

log = logging.getLogger(__name__)
settings = get_settings()

SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$")
HEX_RE = re.compile(r"^#[0-9a-fA-F]{6}$")
MAX_JSON_BYTES = 1_000_000
MIN_MODULES = 2
ONE_MODULE = ("A course needs at least 2 modules. Module 1 is always the free preview, so a one-module course "
              "would give the whole course away — add a second module")

Text = lambda n: Annotated[str, StringConstraints(strip_whitespace=True, max_length=n)]  # noqa: E731
Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class QuestionIn(BaseModel):
    q: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    options: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=500)]] = Field(min_length=2, max_length=6)
    answer: int = Field(ge=0)
    explain: Text(2000) = ""

    @model_validator(mode="after")
    def _answer_in_range(self):
        if self.answer >= len(self.options):
            raise ValueError("pick which option is the right answer")
        if len({o.lower() for o in self.options}) != len(self.options):
            raise ValueError("two options are the same")
        return self


class SectionIn(BaseModel):
    slug: Text(50) = ""
    title: Title
    summary: Text(300) = ""
    minutes: int = Field(default=10, ge=1, le=240)
    content: Annotated[str, StringConstraints(max_length=60_000)] = ""
    quiz: list[QuestionIn] = Field(min_length=1, max_length=30)      # passing it unlocks the next lesson


class TestIn(BaseModel):
    title: Title = "Module test"
    summary: Text(300) = ""
    intro: Annotated[str, StringConstraints(max_length=10_000)] = ""
    pass_mark: int = Field(default=70, ge=1, le=100)
    questions: list[QuestionIn] = Field(min_length=1, max_length=60)


class ModuleIn(BaseModel):
    slug: Text(50) = ""
    title: Title
    subtitle: Text(200) = ""
    description: Text(3000) = ""
    icon: Text(40) = "book"
    outcomes: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)]] = Field(default_factory=list, max_length=12)
    sections: list[SectionIn] = Field(min_length=1, max_length=30)
    test: TestIn


class CourseIn(BaseModel):
    slug: Text(50) = ""
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=120)]
    tagline: Text(200) = ""
    description: Text(3000) = ""
    icon: Text(40) = "book"
    gradient: list[str] = Field(default_factory=lambda: ["#7c5cff", "#00d4ff"], min_length=2, max_length=2)
    level: Text(60) = "Beginner"
    tags: list[Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]] = Field(default_factory=list, max_length=10)
    order: int = Field(default=200, ge=1, le=10_000)
    modules: list[ModuleIn] = Field(min_length=1, max_length=40)

    @field_validator("modules")
    @classmethod
    def _two_modules(cls, v: list) -> list:
        if len(v) < MIN_MODULES:
            raise ValueError(ONE_MODULE)
        return v

    @field_validator("gradient")
    @classmethod
    def _colors(cls, v: list[str]) -> list[str]:
        if not all(HEX_RE.match(c) for c in v):
            raise ValueError("colours must look like #7c5cff")
        return v


def slugify(text: str, fallback: str = "item") -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")[:50].strip("-")
    return s or fallback


def _unique(base: str, taken: set[str]) -> str:
    slug, n = base, 2
    while slug in taken:
        suffix = f"-{n}"
        slug = f"{base[:50 - len(suffix)]}{suffix}"
        n += 1
    taken.add(slug)
    return slug


def _slug_or_new(given: str, title: str, taken: set[str], fallback: str) -> str:
    given = given.lower()
    if given and SLUG_RE.match(given) and given not in taken:
        taken.add(given)
        return given
    return _unique(slugify(title, fallback), taken)


def normalise(body: CourseIn, slug: str) -> dict[str, Any]:
    """The course as stored: the YAML shape, every module and lesson with a stable slug (kept once given, so
    renaming a lesson doesn't lose anyone's progress)."""
    data = body.model_dump()
    data["slug"] = slug
    module_slugs: set[str] = set()
    for mi, m in enumerate(data["modules"], start=1):
        m["slug"] = _slug_or_new(m["slug"], m["title"], module_slugs, f"module-{mi}")
        section_slugs: set[str] = set()
        for si, s in enumerate(m["sections"], start=1):
            s["slug"] = _slug_or_new(s["slug"], s["title"], section_slugs, f"lesson-{si}")
    return data


def check(data: dict[str, Any]) -> Topic:
    """Parse the course exactly as learners will get it; raises ValueError with a readable reason."""
    if len(data.get("modules") or []) < MIN_MODULES:
        raise ValueError(ONE_MODULE)
    if len(json.dumps(data).encode()) > MAX_JSON_BYTES:
        raise ValueError("This course is too big to save in one go (over 1 MB) — split it into two courses")
    try:
        return parse_course_dict(data, settings.project_pass_mark)
    except (ContentError, KeyError, TypeError, ValueError) as exc:
        raise ValueError(f"The course doesn't load: {exc}") from exc


def refresh(db: Session) -> int:
    """Put every published course into the registry (a broken one is skipped and logged, never fatal)."""
    topics: dict[str, Topic] = {}
    for row in db.scalars(select(CustomCourse).where(CustomCourse.published.is_(True))).all():
        if row.slug in registry.file_topics:
            log.warning("custom course %s clashes with a course file of the same slug — skipped", row.slug)
            continue
        try:
            topics[row.slug] = parse_course_dict(row.data, settings.project_pass_mark)
        except Exception as exc:  # noqa: BLE001
            log.error("custom course %s doesn't load: %s", row.slug, exc)
    registry.set_custom(topics)
    return len(topics)


def summary(row: CustomCourse) -> dict[str, Any]:
    mods = row.data.get("modules") or []
    return {
        "slug": row.slug, "title": row.title, "published": row.published, "tagline": row.data.get("tagline", ""),
        "modules": len(mods), "lessons": sum(len(m.get("sections") or []) for m in mods),
        "questions": sum(len(s.get("quiz") or []) for m in mods for s in m.get("sections") or [])
                     + sum(len((m.get("test") or {}).get("questions") or []) for m in mods),
        "created_at": row.created_at, "updated_at": row.updated_at, "live": registry.is_custom(row.slug),
    }
