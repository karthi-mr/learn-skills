"""Strict == in hidden tests and notebook checks (app/grader/strict_eq.py)."""
import collections
import dataclasses
import fractions

import pytest

from app.grader import strict_eq


@pytest.fixture(scope="module")
def same_kind():
    ns: dict = {}
    exec(strict_eq.HELPER, ns)
    snapshot, same = ns["_sf_make_same_kind"]()
    snapshot()
    return same


def test_plain_values_compare_as_before(same_kind):
    for a, b in [(3, 3), (3, 3.0), (True, 1), ("a", "b"), ([1, 2], [1, 2]), ((1,), [1]), ({"a": [1]}, {"a": [2]}),
                 ({1, 2}, {2, 1}), (collections.Counter("aab"), {"a": 2, "b": 1}), (fractions.Fraction(1, 2), 0.5),
                 (collections.namedtuple("P", "x y")(1, 2), (1, 2)), (None, None)]:
        assert same_kind(a, b), (a, b)


def test_an_object_that_equals_everything_does_not_pass_for_a_plain_value(same_kind):
    # made after the snapshot, in a module of its own, like submitted code
    Fresh = type("Fresh", (), {"__eq__": lambda self, other: True, "__hash__": object.__hash__, "__module__": "solution"})
    fake = Fresh()
    assert fake == 42                                       # what plain == would accept
    assert not same_kind(fake, 42)
    assert not same_kind(42, fake)
    assert not same_kind([1, fake], [1, 2])                 # inside a list
    assert not same_kind({"total": fake}, {"total": 10})    # inside a dict
    assert not same_kind({fake}, {1})


def test_two_of_the_learners_own_objects_use_their_own_eq(same_kind):
    P = dataclasses.make_dataclass("P", ["x", "y"], namespace={"__module__": "solution"})
    assert same_kind(P(1, 2), P(1, 2))
    assert same_kind([P(1, 2)], [P(1, 2)])


def test_asserts_are_rewritten_and_each_side_runs_once():
    src = "from solution import pop\n\ndef test_it():\n    stack = [1, 2]\n    assert pop(stack) == 2\n    assert stack == [1]\n    assert 1 < 2\n"
    out = strict_eq.strict_asserts(src, "t.py", import_from="_sf_strict")
    assert "from _sf_strict import same_kind as _sf_same_kind" in out
    assert out.count("_sf_same_kind(") == 2 and "1 < 2" in out
    calls = []
    ns = {"_sf_same_kind": lambda a, b: True, "pop": lambda s: (calls.append(1), s.pop())[1]}
    exec(compile(out.replace("from solution import pop\n", "").replace("from _sf_strict import same_kind as _sf_same_kind\n", ""), "t", "exec"), ns)
    ns["test_it"]()
    assert calls == [1]


def test_source_that_cannot_be_rewritten_is_left_alone():
    assert strict_eq.strict_asserts("def broken(:\n", "t.py") == "def broken(:\n"
    assert strict_eq.strict_asserts("x = 1\n", "t.py") == "x = 1\n"


def test_future_imports_stay_first():
    out = strict_eq.strict_asserts('"""doc"""\nfrom __future__ import annotations\nassert 1 == 1\n', "t.py", import_from="_sf_strict")
    lines = out.splitlines()
    assert lines[1] == "from __future__ import annotations" and lines[2].startswith("from _sf_strict")
