"""Shared test set-up.

Courses must be enrolled in before their lessons, quizzes, tests, projects and exam open (app/routers/learn.py
_require_enrolled). Most tests exercise those features directly with throwaway users, so the enrollment check is
switched off for them; tests marked @pytest.mark.enrollment (tests/test_enrollment.py) run it for real.
"""
import os
import zlib

import pytest


def pytest_collection_modifyitems(config, items):
    """SHARD=2/3 runs the second third of the tests (CI splits the suite across machines). Tests are dealt out by a
    stable hash of their id, so every test runs on exactly one shard and the shards come out about the same size."""
    shard = os.environ.get("SHARD", "")
    if not shard:
        return
    index, total = (int(x) for x in shard.split("/"))
    keep, drop = [], []
    for item in items:
        (keep if zlib.crc32(item.nodeid.encode()) % total == index - 1 else drop).append(item)
    if drop:
        config.hook.pytest_deselected(items=drop)
        items[:] = keep


def pytest_configure(config):
    # Parallel test workers are separate processes: give each its own part of the sandbox users, or two runs could
    # share one user and its process limit (a MongoDB server alone needs about 100 threads). The app is one process.
    worker = os.environ.get("PYTEST_XDIST_WORKER", "gw0").removeprefix("gw")
    if worker.isdigit():
        from app.grader import service
        service._uid_next = int(worker) * 100 % 900
    config.addinivalue_line("markers", "enrollment: run with the real course-enrollment check")
    config.addinivalue_line("markers", "pricing: run with the real paywall (module 1 free, the rest needs an unlock)")
    config.addinivalue_line("markers", "paid_switch: leave the admin's Paid courses switch as the database has it")


@pytest.fixture(autouse=True)
def _skip_paywall(request, monkeypatch):
    """Courses past module 1 need an unlock (app/pricing.py); tests that aren't about that skip the check."""
    if request.node.get_closest_marker("pricing"):
        return
    from app import pricing
    monkeypatch.setattr(pricing, "require_access", lambda *a, **k: None)


@pytest.fixture(autouse=True)
def _courses_are_paid(request, monkeypatch):
    """Courses are free until an admin turns prices on; the pricing tests run with them on."""
    if request.node.get_closest_marker("pricing") and not request.node.get_closest_marker("paid_switch"):
        from app import pricing
        monkeypatch.setattr(pricing, "paid_courses", lambda db: True)


@pytest.fixture(autouse=True)
def _skip_enrollment_check(request, monkeypatch):
    if request.node.get_closest_marker("enrollment"):
        return
    from app import progress
    from app.content.loader import registry
    from app.routers import learn
    monkeypatch.setattr(learn, "_require_enrolled", lambda *a, **k: None)
    monkeypatch.setattr(progress, "enrolled_topics", lambda db, user: set(registry.topics))
