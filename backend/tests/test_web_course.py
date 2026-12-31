"""The HTML & CSS course: content shape, ```web-challenge blocks, the web skills-test grading and the runner page.

Whether every reference solution passes its checks (and every starter fails one) needs a real browser — layout and
computed styles — so that's verified in the browser (see README → HTML & CSS); here we check everything else."""
import re
from types import SimpleNamespace

import pytest

from app import shares, web_runner
from app.config import get_settings
from app.content.loader import ContentError, parse_check, registry
from app.routers.playground import web_runner_page
from app.routers.projects import WebSubmitIn, grade_web


@pytest.fixture(scope="module")
def topic():
    registry.load(get_settings().content_dir)
    t = registry.topic("html-css")
    assert t is not None
    return t


def test_course_shape(topic):
    assert len(topic.modules) == 12
    assert topic.playground == {"path": "/playground?lang=web", "label": "Open the HTML & CSS Playground"}
    for m in topic.modules:
        assert len(m.sections) >= 4, m.slug
        assert m.test is None and m.project is not None and m.project.web, m.slug
        for s in m.sections:
            assert len(s.quiz) == 10, f"{m.slug}/{s.slug}"
            assert all(0 <= q.answer < len(q.options) for q in s.quiz)
            assert "```web-run" in s.content or "```web-challenge" in s.content, f"{m.slug}/{s.slug} has no live example"
        tasks = m.project.web["tasks"]
        assert sum(t["points"] for t in tasks) == 100 and len(tasks) == 5, m.slug
        for t in tasks:
            assert t["checks"] and (t["solution_html"] or t["solution_css"]), f"{m.slug}/{t['id']}"


def _blocks(topic):
    for m in topic.modules:
        for s in m.sections:
            for block in re.findall(r"```web-challenge\n(.*?)\n```", s.content, re.S):
                yield f"{m.slug}/{s.slug}", block


def test_every_lesson_challenge_is_complete(topic):
    blocks = list(_blocks(topic))
    assert len(blocks) >= 40
    for where, block in blocks:
        header = block.split("\n--- ", 1)[0]
        assert re.search(r"^title: \S", header, re.M) and re.search(r"^task: \S", header, re.M), where
        parts = dict(re.findall(r"^--- ([a-z-]+)\n(.*?)(?=^--- |\Z)", block, re.M | re.S))
        assert "checks" in parts and ("solution-html" in parts or "solution-css" in parts), where
        for line in filter(str.strip, parts["checks"].split("\n")):
            parse_check(line, where)


def test_check_syntax():
    assert parse_check("count('li') >= 3 :: Add three items", "t") == {"test": "count('li') >= 3", "message": "Add three items", "width": None}
    assert parse_check("@375 vw === 375 :: Phone width", "t")["width"] == 375
    with pytest.raises(ContentError):
        parse_check("count('li') >= 3", "t")                    # no message
    with pytest.raises(ContentError):
        parse_check("@100 vw > 0 :: too narrow", "t")


def _project():
    tasks = [{"id": "a", "html": "<p>start</p>", "css": "", "checks": [{}, {}, {}, {}]},
             {"id": "b", "html": "", "css": "p{}", "checks": [{}, {}]}]
    for t in tasks:
        t["checks"] = [{"test": "true", "message": f"{t['id']} check {i}", "width": None} for i in range(len(t["checks"]))]
    return SimpleNamespace(web={"tasks": tasks}, pass_mark=70,
                           criteria=[{"id": "a", "title": "A", "points": 60, "hint": "h"}, {"id": "b", "title": "B", "points": 40, "hint": ""}])


def test_grading_is_proportional_and_ignores_untouched_or_malformed_work():
    p = _project()
    full = grade_web(p, WebSubmitIn.model_validate({
        "answers": {"a": {"html": "<p>done</p>"}, "b": {"css": "p { color: red }"}},
        "results": {"a": {"passed": [True] * 4}, "b": {"passed": [True, True]}}}))
    assert full["score"] == 100 and full["passed"] and all(c["passed"] for c in full["criteria"])

    partial = grade_web(p, WebSubmitIn.model_validate({
        "answers": {"a": {"html": "<p>done</p>"}, "b": {"css": "p { color: red }"}},
        "results": {"a": {"passed": [True, True, False, True]}, "b": {"passed": [False, True]}}}))
    assert partial["score"] == 45 + 20 and not partial["passed"]
    assert "3/4 checks pass" in partial["criteria"][0]["message"] and "a check 2" in partial["criteria"][0]["message"]

    untouched = grade_web(p, WebSubmitIn.model_validate({
        "answers": {"a": {"html": "<p>start</p>"}}, "results": {"a": {"passed": [True] * 4}}}))
    assert untouched["score"] == 0 and "starter" in untouched["criteria"][0]["message"]

    short = grade_web(p, WebSubmitIn.model_validate({
        "answers": {"a": {"html": "<p>x</p>"}}, "results": {"a": {"passed": [True]}}}))
    assert short["criteria"][0]["earned"] == 0                  # results must cover every check
    assert short["answers"] == {"a": {"html": "<p>x</p>", "css": ""}}


def test_runner_page_is_sandboxed_with_its_own_nonce():
    resp = web_runner_page()
    policy = resp.headers["content-security-policy"]
    body = resp.body.decode()
    nonce = re.search(r"'nonce-([^']+)'", policy).group(1)
    assert f'<script nonce="{nonce}">' in body
    for part in ("sandbox allow-scripts allow-forms", "connect-src 'none'", "frame-ancestors 'self'", "form-action 'none'"):
        assert part in policy
    assert "allow-same-origin" not in policy
    assert "=== 'dialog') return;" in body                       # <form method="dialog"> may close its dialog
    assert web_runner.page()[1] != web_runner.page()[1]          # a fresh nonce per request


def test_web_playground_can_be_shared():
    assert "web" in shares.KINDS
