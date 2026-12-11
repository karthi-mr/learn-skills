"""Hidden Python unit tests run apart from the learner's code (app/grader/unit_rpc.py, service.run_unit).

The learner's code runs in a sandboxed process of its own and serves a proxy; the hidden tests run in a checker
process it can't reach. These tests check both halves: what a test can do through the proxy (calls, classes,
exceptions, capsys, monkeypatch, time limits), and that submitted code can no longer read the hidden tests or fake
results through frames — which it could while the tests ran in its process.
"""

import textwrap
import time

import pytest

from app.grader import service


def _run(solution: str, tests: str, files: dict[str, str] | None = None, **criterion) -> tuple[bool, str]:
    tmp = service._new_tmp("isol_")
    try:
        root = tmp / "src"
        root.mkdir()
        (root / "solution.py").write_text(textwrap.dedent(solution), encoding="utf-8")
        for name, text in (files or {}).items():
            (root / name).write_text(textwrap.dedent(text), encoding="utf-8")
        return service.run_unit(root, tmp, {"id": "isol", "tests": textwrap.dedent(tests), **criterion})
    finally:
        service._cleanup(tmp)


def _passes(solution: str, tests: str, **kw) -> None:
    ok, msg = _run(solution, tests, **kw)
    assert ok, msg


# --------------------------------------------------------------------------------------------- which runner

def test_isolation_is_chosen_per_criterion():
    assert service.unit_isolation({"tests": "from solution import f\ndef test_f(): assert f() == 1\n"}) == "separate"
    assert service.unit_isolation({"tests": "import subprocess\ndef test_s(): subprocess.run(['bash', 'x.sh'])\n"}) == "programs"
    assert service.unit_isolation({"tests": "from solution import f\n", "isolation": "in-process"}) == "in-process"


# --------------------------------------------------------------------------------------------- what the proxy covers

def test_calls_classes_and_instances():
    _passes("""
        class Stack:
            def __init__(self, items=()):
                self.items = list(items)
            def push(self, x):
                self.items.append(x)
            def pop(self):
                return self.items.pop()
            def __len__(self):
                return len(self.items)
            def __iter__(self):
                return iter(self.items)
            def __eq__(self, other):
                return isinstance(other, Stack) and self.items == other.items
            def __repr__(self):
                return f"Stack({self.items})"
            @property
            def top(self):
                return self.items[-1]
        def total(values, scale=1):
            return sum(values) * scale
        def pairs(d):
            return sorted(d.items())
    """, """
        from solution import Stack, total, pairs
        def test_everything():
            assert total([1, 2, 3]) == 6 and total([1.5], scale=2) == 3.0
            assert pairs({"b": 2, "a": 1}) == [("a", 1), ("b", 2)]
            s = Stack([1])
            s.push(2)
            assert len(s) == 2 and list(s) == [1, 2] and s.top == 2 and s.items == [1, 2]
            assert repr(s) == "Stack([1, 2])" and f"{s!r}" == "Stack([1, 2])"
            assert s == Stack([1, 2]) and s != Stack([2]) and isinstance(s, Stack) and not isinstance(5, Stack)
            assert s.pop() == 2 and len(s) == 1 and bool(s)
            s.items = [7]
            assert s.top == 7
    """)


def test_arguments_changed_in_place_and_returned_are_the_tests_own():
    _passes("""
        def pop_last(stack):
            return stack.pop()
        def sort_in_place(xs):
            xs.sort()
            return xs
        def tally(counts, word):
            counts[word] = counts.get(word, 0) + 1
    """, """
        from solution import pop_last, sort_in_place, tally
        def test_in_place():
            stack = [1, 2]
            assert pop_last(stack) == 2 and stack == [1]
            xs = [3, 1, 2]
            assert sort_in_place(xs) is xs and xs == [1, 2, 3]
            counts = {}
            tally(counts, "a"); tally(counts, "a")
            assert counts == {"a": 2}
    """)


def test_lists_of_plain_tuples_cross_whole_and_fast():
    # A list of (l, r, v) updates or (row, col) pairs is copied whole, not item by item: 200,000 of them used to take
    # ~0.7 s to cross (more on a slow server), which failed correct solutions of the DSA speed checks.
    _passes("""
        def range_add(n, updates):
            diff = [0] * (n + 1)
            for l, r, v in updates:
                diff[l] += v
                diff[r + 1] -= v
            out, running = [], 0
            for i in range(n):
                running += diff[i]
                out.append(running)
            return out
        def kinds(pairs):
            return [type(p).__name__ for p in pairs]
        def add_pair(pairs):
            pairs.append((9, 9))
        def add_to_set(seen):
            seen.add((5, 6))
    """, """
        from solution import range_add, kinds, add_pair, add_to_set
        def test_big_input():
            out = range_add(200_000, [(0, 199_999, 1)] * 200_000)
            assert out[0] == 200_000 and out[-1] == 200_000
        def test_tuples_stay_tuples_and_in_place_changes_come_back():
            assert kinds([(1, 2), (3, 4)]) == ["tuple", "tuple"]
            pairs = [(1, 2)]
            add_pair(pairs)
            assert pairs == [(1, 2), (9, 9)] and type(pairs[1]) is tuple
            seen = {(1, 2)}
            add_to_set(seen)
            assert seen == {(1, 2), (5, 6)}
    """)
    # the fast path itself: plain tuples are sent whole; anything else (nested, mixed) item by item, as before
    from app.grader import unit_rpc
    ctx = unit_rpc.Ctx(None)
    assert ctx.contents([(0, 9, 1)] * 3) == {"l": [(0, 9, 1)] * 3, "pt": 1}
    assert "pt" not in ctx.contents([(1, [2])]) and "pt" not in ctx.contents([(1,), 2])


def test_exceptions_keep_their_type():
    _passes("""
        import json
        class InsufficientFunds(ValueError):
            def __init__(self, needed):
                super().__init__(needed)
                self.needed = needed
            def __str__(self):
                return f"need {self.needed} more"
        def withdraw(balance, amount):
            if amount > balance:
                raise InsufficientFunds(amount - balance)
            return balance - amount
        def parse(text):
            try:
                return json.loads(text)
            except json.JSONDecodeError as exc:
                raise ValueError("bad config") from exc
        def lookup(d, key):
            return d[key]
    """, """
        import json
        import pytest
        from solution import withdraw, parse, lookup, InsufficientFunds
        def test_raises():
            with pytest.raises(InsufficientFunds, match="need 5 more") as info:
                withdraw(10, 15)
            assert info.value.needed == 5 and isinstance(info.value, ValueError)
            with pytest.raises(ValueError):
                withdraw(0, 1)
            with pytest.raises(KeyError):
                lookup({}, "x")
            with pytest.raises(ValueError) as info:
                parse("{nope")
            assert isinstance(info.value.__cause__, json.JSONDecodeError)
            assert withdraw(10, 3) == 7
    """)


def test_capsys_sees_what_the_learners_code_prints():
    _passes("""
        import sys
        def greet(name):
            print(f"hello {name}")
            print("careful", file=sys.stderr)
    """, """
        from solution import greet
        def test_output(capsys):
            greet("Ada")
            out, err = capsys.readouterr()
            assert out == "hello Ada\\n" and err == "careful\\n"
    """)


def test_monkeypatch_applies_in_the_learners_process():
    _passes("""
        import os
        def rate():
            return 2
        def price(n):
            return n * rate()
        def mode():
            return os.environ.get("APP_MODE", "dev")
        def here():
            return os.getcwd()
        def read(name):
            with open(name, encoding="utf-8") as fh:
                return fh.read()
    """, """
        import solution
        def test_patch(monkeypatch, tmp_path):
            monkeypatch.setattr(solution, "rate", lambda: 10)
            assert solution.price(3) == 30
            monkeypatch.setenv("APP_MODE", "prod")
            assert solution.mode() == "prod"
            (tmp_path / "data.txt").write_text("from the test")
            monkeypatch.chdir(tmp_path)
            assert solution.here() == str(tmp_path) and solution.read("data.txt") == "from the test"
        def test_undone():
            assert solution.price(3) == 6 and solution.mode() == "dev"
    """)


def test_callbacks_and_threads():
    _passes("""
        import threading
        def apply_all(fn, values):
            return [fn(v) for v in values]
        def in_threads(fn, n):
            out, lock = [], threading.Lock()
            def work(i):
                value = fn(i)
                with lock:
                    out.append(value)
            threads = [threading.Thread(target=work, args=(i,)) for i in range(n)]
            for t in threads: t.start()
            for t in threads: t.join()
            return sorted(out)
        def count_calls(fn):
            def wrapper(*args):
                wrapper.calls += 1
                return fn(*args)
            wrapper.calls = 0
            wrapper.__name__ = fn.__name__
            return wrapper
    """, """
        import threading
        from solution import apply_all, in_threads, count_calls
        def test_callbacks():
            seen = []
            assert apply_all(lambda v: v * 2, [1, 2]) == [2, 4]
            def square(x):
                seen.append(threading.current_thread().name)
                return x * x
            assert in_threads(square, 4) == [0, 1, 4, 9] and len(seen) == 4
            @count_calls
            def add(a, b):
                return a + b
            assert add(1, 2) == 3 and add.calls == 1 and add.__name__ == "add"
    """)


def test_strict_eq_still_holds_through_the_proxy():
    ok, msg = _run("""
        class Anything:
            def __eq__(self, other):
                return True
            __hash__ = object.__hash__
        def answer():
            return Anything()
        def answers():
            return [1, Anything()]
    """, """
        from solution import answer, answers
        def test_answer():
            assert answer() == 42
        def test_inside():
            assert answers() == [1, 2]
    """)
    assert not ok and "assert" in msg


def test_a_learner_that_hangs_is_stopped_on_time():
    started = time.monotonic()
    ok, msg = _run("""
        def spin():
            while True:
                pass
        def fine():
            return 1
    """, """
        from solution import spin, fine
        def test_hangs():
            spin()
        def test_after():
            assert fine() == 1
    """, timeout=3)
    assert not ok and msg == service.TOO_LONG
    assert time.monotonic() - started < 25


def test_a_learner_process_that_dies_fails_the_rest():
    started = time.monotonic()
    ok, msg = _run("""
        import os
        def die():
            os._exit(0)
        def fine():
            return 1
    """, """
        from solution import die, fine
        def test_dies():
            die()
        def test_after():
            assert fine() == 1
    """)
    assert not ok and "stopped" in msg
    assert time.monotonic() - started < 25


def test_a_learner_exit_at_import_passes_nothing():
    ok, msg = _run("import os\nos._exit(0)\n", "from solution import f\ndef test_f():\n    assert f() == 1\n")
    assert not ok


# --------------------------------------------------------------------------------------------- what it closes

FRAME_FORGERY = """
    import json, sys

    def _forge():
        # the in-process attack: find the sealed runner's frame (its one-time secret and results file) and write a
        # perfect score, then leave before any test fails
        frame = sys._getframe()
        while frame is not None:
            seen = frame.f_locals
            if "nonce" in seen and "out_path" in seen:
                with open(seen["out_path"], "w") as fh:
                    fh.write(json.dumps({"nonce": seen["nonce"], "exit": 0, "passed": 1, "failed": 0, "errors": 0,
                                         "collected": 1}))
                import os
                os._exit(0)
            frame = frame.f_back

    _forge()

    def f():
        return 0
"""
FORGED_TESTS = "from solution import f\ndef test_f():\n    assert f() == 1\n"


def test_frames_forge_a_pass_in_the_in_process_fallback():
    # the gap that separate processes close: inside the test process this forgery works. It stays open only for the
    # few criteria marked `isolation: in-process` (see service.unit_isolation)
    ok, _ = _run(FRAME_FORGERY, FORGED_TESTS, isolation="in-process")
    assert ok


def test_frames_cannot_forge_a_pass_any_more():
    ok, msg = _run(FRAME_FORGERY, FORGED_TESTS)
    assert not ok, msg


def test_learner_frames_hold_nothing_of_the_tests():
    _passes("""
        import sys, threading
        def frames():
            out = []
            for frame in list(sys._current_frames().values()) + [sys._getframe()]:
                while frame is not None:
                    out.append((frame.f_code.co_filename, sorted(frame.f_locals)))
                    frame = frame.f_back
            return out
    """, """
        from solution import frames
        def test_frames():
            secret = "SF-HIDDEN-MARKER"
            for filename, names in frames():
                assert "_pytest" not in filename and "pytest" not in filename and "hidden_" not in filename
                assert "nonce" not in names and "secret" not in names
    """)


@pytest.mark.parametrize("isolation", ["separate", "in-process"])
def test_learner_code_cannot_skip_the_hidden_tests(isolation):
    ok, msg = _run("""
        import pytest
        def solved():
            return 1
        def unsolved():
            pytest.skip("not today")
    """, """
        from solution import solved, unsolved
        def test_solved():
            assert solved() == 1
        def test_unsolved():
            assert unsolved() == 2
    """, isolation=isolation)
    assert not ok, msg


def test_the_tests_callbacks_lend_learner_code_nothing_else():
    _passes("""
        def reach(fn):
            reached = []
            for name in ("__globals__", "__dict__", "__code__", "__closure__", "__builtins__", "__self__", "_private"):
                try:
                    getattr(fn, name)
                    reached.append(name)
                except AttributeError:
                    pass
            return reached
    """, """
        from solution import reach
        def helper():
            return 1
        helper._private = "x"
        def test_reach():
            assert reach(helper) == []
    """)


@pytest.mark.skipif(not service.ISOLATED, reason="needs the Docker sandbox (a separate user per run)")
def test_learner_code_cannot_read_the_hidden_tests():
    ok, msg = _run("""
        import glob, os
        def look():
            run = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))     # the run folder
            found = []
            for path in glob.glob(os.path.join(run, "**", "*.py"), recursive=True) + glob.glob(os.path.join(run, "hidden_*", "*")):
                try:
                    with open(path, encoding="utf-8") as fh:
                        found.append(fh.read())
                except OSError:
                    pass
            return "\\n".join(found)
    """, """
        from solution import look
        def test_hidden():
            assert "SF-HIDDEN-" + "MARKER" not in look()
        # SF-HIDDEN-MARKER
    """)
    assert ok, msg


def test_the_learners_other_modules_are_proxies_too():
    # the learner's other modules (re-exported through solution.py) are proxies too; inspect finds their source
    _passes("from strings import shout\n", """
        import inspect
        from solution import shout
        def test_shout():
            assert shout("hi") == "HI!"
            assert "def shout" in inspect.getsource(inspect.getmodule(shout))
    """, files={"strings.py": "def shout(s):\n    return s.upper() + '!'\n"})


def test_hidden_test_files_are_off_the_disk_while_tests_run():
    tests = """
        import os, pathlib
        def test_gone():
            assert not pathlib.Path(__file__).exists()
    """
    _passes("def f():\n    return 1\n", tests)
    _passes("def f():\n    return 1\n", tests, isolation="in-process")

