"""Learning paths: suggested orders through the courses for a goal, and a path certificate once every course on the
path has its own certificate.

The list matches frontend/src/lib/paths.js (tests/test_paths.py checks that they agree). A course that isn't
installed on this copy is left out of a path; a path needs at least 2 courses here to count.
"""

import secrets
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from .content.loader import registry
from .models import Certificate, PathCertificate, User

PATHS: list[dict[str, Any]] = [
    {"id": "web", "title": "Web developer", "blurb": "Build and ship interactive websites",
     "topics": ["html-css", "javascript", "typescript", "react", "git-cicd"]},
    {"id": "backend", "title": "Backend developer", "blurb": "APIs, databases and deployment",
     "topics": ["python", "sql-postgres", "fastapi", "docker-kubernetes", "system-design"]},
    {"id": "python-web", "title": "Python web developer",
     "blurb": "Websites with Flask and Django",
     "topics": ["python", "sql-postgres", "flask", "django", "redis", "celery", "mongodb"]},
    {"id": "data", "title": "Data analyst", "blurb": "Clean, analyse and chart data",
     "topics": ["python", "spreadsheets", "numpy-pandas", "matplotlib-seaborn", "statistics", "sql-postgres"]},
    {"id": "ai", "title": "AI / ML engineer", "blurb": "The maths, the data and LLM apps",
     "topics": ["python", "math-ai-dsa", "numpy-pandas", "machine-learning", "ai-llm-engineering"]},
    {"id": "interviews", "title": "Coding interviews", "blurb": "Algorithms and system design rounds",
     "topics": ["python", "javascript", "dsa", "system-design"]},
    {"id": "devops", "title": "Cloud & DevOps", "blurb": "Linux, pipelines, containers and AWS",
     "topics": ["linux", "git-cicd", "docker-kubernetes", "networking-security", "aws-cloud"]},
]
MIN_COURSES = 2


def path(path_id: str) -> dict[str, Any]:
    p = next((p for p in PATHS if p["id"] == path_id), None)
    if p is None or len(installed(p)) < MIN_COURSES:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such learning path")
    return p


def installed(p: dict[str, Any]) -> list[str]:
    return [t for t in p["topics"] if t in registry.topics]


def progress(db: Session, user: User) -> list[dict[str, Any]]:
    """Every path with each course's certificate (if any) and the path certificate (if claimed)."""
    certs = {c.topic_slug: c for c in db.scalars(select(Certificate).where(Certificate.user_id == user.id)).all()}
    claimed = {c.path_id: c for c in db.scalars(select(PathCertificate).where(PathCertificate.user_id == user.id)).all()}
    out = []
    for p in PATHS:
        slugs = installed(p)
        if len(slugs) < MIN_COURSES:
            continue
        courses = [{"slug": s, "title": registry.topics[s].title,
                    "certificate": certs[s].code if s in certs else None} for s in slugs]
        done = sum(1 for c in courses if c["certificate"])
        cert = claimed.get(p["id"])
        out.append({"id": p["id"], "title": p["title"], "blurb": p["blurb"], "courses": courses,
                    "done": done, "total": len(courses), "ready": done == len(courses),
                    "certificate": cert.code if cert else None})
    return out


def claim(db: Session, user: User, path_id: str) -> PathCertificate:
    p = path(path_id)
    existing = db.scalar(select(PathCertificate).where(PathCertificate.user_id == user.id, PathCertificate.path_id == p["id"]))
    if existing:
        return existing
    slugs = installed(p)
    certs = {c.topic_slug: c for c in db.scalars(select(Certificate).where(
        Certificate.user_id == user.id, Certificate.topic_slug.in_(slugs))).all()}
    missing = [registry.topics[s].title for s in slugs if s not in certs]
    if missing:
        raise HTTPException(status.HTTP_409_CONFLICT,
                            "Earn the certificate of every course on this path first — still to go: " + ", ".join(missing))
    cert = PathCertificate(
        code=secrets.token_urlsafe(9), user_id=user.id, path_id=p["id"], name=user.name,
        details={"title": p["title"], "blurb": p["blurb"],
                 "courses": [{"slug": s, "title": registry.topics[s].title, "certificate": certs[s].code,
                              "issued_at": certs[s].issued_at.isoformat()} for s in slugs]})
    db.add(cert)
    db.commit()
    return cert


def public(cert: PathCertificate) -> dict[str, Any]:
    """The shareable view: the learner's name (never their email), the path and its courses."""
    return {"code": cert.code, "name": cert.name, "path_id": cert.path_id, "title": cert.details.get("title", cert.path_id),
            "blurb": cert.details.get("blurb", ""), "courses": cert.details.get("courses", []),
            "issued_at": cert.issued_at.isoformat()}
