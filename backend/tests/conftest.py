"""Shared test set-up.

Courses must be enrolled in before their lessons, quizzes, tests, projects and exam open (app/routers/learn.py
_require_enrolled). Most tests exercise those features directly with throwaway users, so the enrollment check is
switched off for them; tests marked @pytest.mark.enrollment (tests/test_enrollment.py) run it for real.
"""
import pytest


def pytest_configure(config):
    config.addinivalue_line("markers", "enrollment: run with the real course-enrollment check")


@pytest.fixture(autouse=True)
def _skip_enrollment_check(request, monkeypatch):
    if request.node.get_closest_marker("enrollment"):
        return
    from app import progress
    from app.content.loader import registry
    from app.routers import learn
    monkeypatch.setattr(learn, "_require_enrolled", lambda db, user, topic_slug: None)
    monkeypatch.setattr(progress, "enrolled_topics", lambda db, user: set(registry.topics))
