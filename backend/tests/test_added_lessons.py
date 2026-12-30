"""A lesson added to a course later is something new to do, but never closes what a learner had already reached."""
from app.config import get_settings
from app.content.loader import ContentRegistry
from app.progress import Activity, topic_progress

registry = ContentRegistry()
registry.load(get_settings().content_dir)


def _course():
    return next(t for t in registry.topics.values() if len(t.modules) > 2 and all(m.project for m in t.modules)
                and len(t.modules[0].sections) > 2)


def _progress(topic, passed, projects=None, skipped=(), tried=()):
    best = {(topic.slug, m.slug, s.slug): (len(s.quiz), len(s.quiz), 1) for m, s in passed}
    best |= {(topic.slug, m.slug, s.slug): (0, len(s.quiz), 1) for m, s in tried}
    activity = Activity(quiz_best=best, proj_best={(topic.slug, slug): v for slug, v in (projects or {}).items()},
                        skipped={(topic.slug, slug) for slug in skipped}, solved=set(), certificates={}, view_modes=set(),
                        enrolled={}, unlocked={topic.slug})
    return topic_progress(None, None, topic, activity)


def _all_but(module, index):
    return [(module, s) for i, s in enumerate(module.sections) if i != index]


def test_new_lesson_in_a_finished_module_keeps_later_modules_open():
    t = _course()
    first = t.modules[0]
    p = _progress(t, _all_but(first, 1), {})
    assert not p["modules"][1]["unlocked"] and not p["modules"][0]["project"]["unlocked"]      # the normal rule still holds
    p = _progress(t, _all_but(first, 1), {first.slug: (100, 1)})
    m = p["modules"][0]
    assert p["modules"][1]["unlocked"] and m["project"]["unlocked"] and m["cleared"]
    assert not m["completed"] and m["sections"][1]["unlocked"] and not m["sections"][1]["passed"]     # the new lesson is left to do
    assert m["sections"][2]["unlocked"]


def test_new_lesson_after_a_put_off_or_started_project():
    t = _course()
    first = t.modules[0]
    assert _progress(t, _all_but(first, 1), skipped=[first.slug])["modules"][1]["unlocked"]
    m = _progress(t, _all_but(first, 1), {first.slug: (10, 1)})["modules"]
    assert m[0]["project"]["unlocked"] and not m[1]["unlocked"]                                # started, not passed


def test_a_lesson_already_tried_stays_open():
    t = _course()
    first = t.modules[0]
    m = _progress(t, [(first, first.sections[0])], tried=[(first, first.sections[2])])["modules"][0]
    assert m["sections"][1]["unlocked"] and m["sections"][2]["unlocked"]


def test_the_exam_stays_open_but_the_certificate_waits():
    t = _course()
    passed = [(m, s) for m in t.modules for s in m.sections][1:]
    p = _progress(t, passed, {m.slug: (100, 1) for m in t.modules})
    assert p["exam"]["unlocked"] and not p["completed"] and not p["exam"]["certificate_ready"]
