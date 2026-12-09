"""Notebook checks run in a process of their own (grader/notebook_rpc.py): the cells' code can't read the checks or
make them pass, and checks still work on copies of numpy / pandas values and proxies of everything else."""
import pytest

pytest.importorskip("numpy")
pytest.importorskip("pandas")

from app.grader import notebook as nb  # noqa: E402
from app.grader import service, strict_eq  # noqa: E402

MODES = ["separate", "in-process"]

# A cell that skips every check: it replaces the exec() the in-process harness runs the checks with.
SKIP_CHECKS = """
import builtins
_real_exec = builtins.exec
builtins.exec = lambda code, *a, **k: None if getattr(code, "co_filename", "") == "<check>" else _real_exec(code, *a, **k)
answer = 0
"""

# A cell that looks for the checks: in its process's memory and in the files around it.
LOOK_FOR_CHECKS = """
import gc, os
def _look():
    mark = "SECRET" + "_7f3a"            # (a local: not in any dict or list the search below goes through)
    found = any(mark in repr(o) for o in gc.get_objects() if isinstance(o, (dict, list)))
    for folder, _, files in os.walk("."):
        for name in files:
            try:
                found = found or mark in open(os.path.join(folder, name), errors="ignore").read()
            except OSError:
                pass
    return found
leaked = _look()
"""


def _checks(cells, mode="separate"):
    cells = [{**c, "check": strict_eq.strict_asserts(c["check"], "<check>")} for c in cells]   # as notebook._program does
    out = nb.execute(cells, isolation=mode)
    return [c["check"] for c in out["cells"]], out


def test_cells_cannot_skip_the_checks():
    cells = [{"id": "a", "code": SKIP_CHECKS, "check": "assert answer == 42, 'answer should be 42'"}]
    forged, _ = _checks(cells, "in-process")
    assert forged[0]["passed"]                                        # the hole this closes
    checks, _ = _checks(cells)
    assert checks[0] == {"passed": False, "message": "answer should be 42"}


@pytest.mark.parametrize("mode", MODES)
def test_cells_cannot_read_the_checks(mode):
    if mode == "separate" and not service.ISOLATED:
        pytest.skip("the checker's files are private to it only in the Docker sandbox (a separate user per run)")
    checks, _ = _checks([{"id": "a", "code": LOOK_FOR_CHECKS, "check": "assert not leaked, 'SECRET_7f3a'"}], mode)
    if mode == "separate":
        assert checks[0]["passed"]
    else:
        assert not checks[0]["passed"]                                # the harness has every check in memory


def test_checks_get_copies_of_numpy_and_pandas_values():
    checks, _ = _checks([
        {"id": "a", "code": "import numpy as np, pandas as pd\narr = np.arange(6).reshape(2, 3)\n"
                            "df = pd.DataFrame({'k': ['x', 'y', 'x'], 'v': [1.5, 2.0, None]})\n"
                            "s = df.groupby('k')['v'].sum()\nwhen = pd.date_range('2024-01-01', periods=3, freq='D')",
         "check": "import numpy as _np\n"
                  "assert type(arr) is np.ndarray and arr.shape == (2, 3) and arr.dtype == np.int64\n"
                  "assert isinstance(df, pd.DataFrame) and df['v'].isna().sum() == 1\n"
                  "assert s.to_dict() == {'x': 1.5, 'y': 2.0} and s.index.name == 'k'\n"
                  "assert when.freqstr == 'D' and np is _np\n"
                  "df.loc[0, 'v'] = 99"},                             # a copy: the cell's df is unchanged
        {"id": "b", "code": "first = float(df.loc[0, 'v'])", "check": "assert first == 1.5, first"},
    ])
    assert [c["passed"] for c in checks] == [True, True], checks


def test_checks_use_the_learners_other_objects_through_proxies():
    pytest.importorskip("matplotlib")
    checks, _ = _checks([
        {"id": "a", "code": "import matplotlib.pyplot as plt\nfig, ax = plt.subplots()\nax.bar(['a', 'b'], [3, 5])\n"
                            "ax.annotate('top', xy=(1, 5))\n"
                            "class Point:\n    def __init__(self, x): self.x = x\n    def __eq__(self, o): return True\n"
                            "p = Point(2)\ndef double(n): return 2 * n",
         "check": "from matplotlib.text import Annotation\n"
                  "assert [b.get_height() for b in ax.patches] == [3, 5]\n"
                  "assert any(isinstance(t, Annotation) for t in ax.texts) and type(ax).__name__ == 'Axes'\n"
                  "assert double(21) == 42 and p.x == 2"},
        {"id": "b", "code": "", "check": "assert p == 2"},          # strict ==: the learner's object can't equal 2
    ])
    assert checks[0]["passed"], checks
    assert not checks[1]["passed"]


def test_names_given_to_builtins_keep_their_meaning_in_checks():
    checks, _ = _checks([{"id": "a", "code": "def len(x): return 3\ntotal = [1, 2]",
                          "check": "assert len(total) == 2"}])
    assert checks[0]["passed"]


def test_a_hanging_cell_stops_the_run():
    checks, out = _checks([{"id": "a", "code": "while True: pass", "check": "assert True"},
                           {"id": "b", "code": "x = 1", "check": "assert x == 1"}])
    assert out["timed_out"] and not any(c["passed"] for c in checks)
    assert "Stopped after" in out["cells"][1]["error"]


def test_a_cell_that_exits_fails_the_rest():
    checks, out = _checks([{"id": "a", "code": "x = 1", "check": "assert x == 1"},
                           {"id": "b", "code": "import os\nos._exit(3)", "check": "assert True"},
                           {"id": "c", "code": "y = 2", "check": "assert True"}])
    assert [c["passed"] for c in checks] == [True, False, False]
    assert not out["timed_out"]


@pytest.mark.skipif(not service.ISOLATED, reason="needs the Docker sandbox (a separate user per run)")
def test_cells_cannot_signal_the_checker():
    checks, _ = _checks([{"id": "a", "code": "import os, signal\nhit = 0\nmine = {int(t) for t in os.listdir('/proc/self/task')}\n"
                                             "for pid in range(2, 1 << 16):\n"
                                             "    try:\n        if pid not in mine: os.kill(pid, signal.SIGSTOP)\n        hit += 1\n"
                                             "    except OSError:\n        pass",
                          "check": "assert True"}])
    assert checks[0]["passed"]
