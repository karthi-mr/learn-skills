"""The public course catalogue (/courses): every course with what's in it and its price, for people who haven't
signed up yet. No account needed; nothing about learners is included."""

from typing import Annotated, Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import planner, pricing
from ..content.loader import registry
from ..db import get_db

router = APIRouter(prefix="/api", tags=["catalog"])


@router.get("/catalog")
def catalog(db: Annotated[Session, Depends(get_db)]) -> list[dict[str, Any]]:
    prices = pricing.all_prices(db)
    out = []
    for slug, t in registry.topics.items():
        p = prices[slug]
        out.append({
            "slug": slug, "title": t.title, "tagline": t.tagline, "description": t.description, "icon": t.icon,
            "gradient": t.gradient, "level": t.level, "tags": t.tags,
            "modules": [{"title": m.title, "subtitle": m.subtitle, "lessons": len(m.sections),
                         "ends_with": "test" if m.test else "project"} for m in t.modules],
            "lessons": sum(len(m.sections) for m in t.modules),
            "projects": sum(1 for m in t.modules if m.project),
            "total_minutes": planner.course_minutes(t),
            "price_paise": p.price_paise, "xp_cost": p.xp_cost, "free": p.free,
        })
    return out
