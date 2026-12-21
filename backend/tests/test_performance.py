"""Progress pages must not issue queries per topic: activity is loaded once and shared."""
import random
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session

from app import insights as ins
from app.config import get_settings
from app.content.loader import registry
from app.db import Base
from app.models import QuizAttempt, User
from app.routers import learn, study


@pytest.fixture()
def env():
    registry.load(get_settings().content_dir)
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    counter = {"n": 0}
    event.listen(engine, "before_cursor_execute", lambda *a, **k: counter.__setitem__("n", counter["n"] + 1))
    with Session(engine) as db:
        u = User(email="perf@example.com", name="Perf", password_hash="x")
        db.add(u); db.commit()
        random.seed(3)
        now = datetime.now(UTC)
        for t in registry.topics.values():
            for m in t.modules[:3]:
                for s in m.sections:
                    db.add(QuizAttempt(user_id=u.id, topic_slug=t.slug, module_slug=m.slug, section_slug=s.slug,
                                       score=random.randint(5, 10), total=10, answers={}, created_at=now - timedelta(days=random.randint(0, 30))))
        db.commit()
        yield db, u, counter


def _queries(counter, fn):
    counter["n"] = 0
    result = fn()
    return counter["n"], result


def test_query_counts_do_not_grow_with_topics(env):
    db, u, counter = env
    assert len(registry.topics) >= 8
    n_topics, _ = _queries(counter, lambda: learn.list_topics(db, u))
    n_dash, dash = _queries(counter, lambda: study.my_dashboard(db, u))
    n_insights, _ = _queries(counter, lambda: ins.insights(db, u))
    assert n_topics <= 11, n_topics         # 7 activity queries (incl. enrollments) + unlocks + prices + pins + user
    assert n_dash <= 19, n_dash             # (+2 for course unlocks and prices)
    assert n_insights <= 12, n_insights
    assert set(dash) == {"stats", "insights", "summary", "nudges"}


def test_dashboard_matches_individual_endpoints(env):
    db, u, _ = env
    dash = study.my_dashboard(db, u)
    assert dash["stats"] == study.my_stats(db, u)
    separate = ins.summary(db, u)
    assert dash["summary"]["overall"] == separate["overall"] and dash["summary"]["topics"] == separate["topics"]
    assert dash["insights"]["next_steps"] == ins.insights(db, u)["next_steps"]
