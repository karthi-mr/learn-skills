"""Notebook playground kernels: variables persist between runs, setup replay for a fresh kernel, the time limit
interrupts (and keeps the variables), Stop, restart, inspecting variables, idle reaping and the per-user cap."""
import threading
import time

import pytest

from app.grader import kernel as kmod
from app.grader.kernel import KernelManager


@pytest.fixture()
def km():
    m = KernelManager()
    yield m
    m.shutdown_all()


def cell(cid, code):
    return {"id": cid, "code": code}


def test_variables_persist_and_only_the_run_cell_comes_back(km):
    r1 = km.run(1, "nb", None, [], [cell("a", "x = 20\nprint('hi')")])
    assert r1["fresh"] and r1["cells"][0]["stdout"] == "hi\n" and r1["kernel_id"]
    r2 = km.run(1, "nb", r1["kernel_id"], [cell("a", "x = 999")], [cell("b", "x + 1")])
    assert not r2["fresh"] and r2["kernel_id"] == r1["kernel_id"]
    assert [c["id"] for c in r2["cells"]] == ["b"] and r2["cells"][0]["display"] == "21"     # setup wasn't replayed
    names = {v["name"]: v for v in r2["vars"]}
    assert names["x"]["type"] == "int" and names["x"]["value"] == "20"
    assert r2["cells"][0]["count"] == 2


def test_a_new_kernel_replays_the_setup_cells_quietly(km):
    r = km.run(1, "nb", "gone-kernel", [cell("a", "y = 5\nprint('setup')"), cell("b", "1/0")], [cell("c", "y * 2")])
    assert r["fresh"] and r["setup_errors"] == 1
    assert [c["id"] for c in r["cells"]] == ["c"] and r["cells"][0]["display"] == "10"


def test_time_limit_interrupts_but_keeps_variables(km, monkeypatch):
    monkeypatch.setattr(kmod, "TIMEOUT", 2)
    first = km.run(1, "nb", None, [], [cell("a", "z = 7")])
    r = km.run(1, "nb", first["kernel_id"], [], [cell("b", "while True:\n    pass"), cell("c", "print('after')")])
    assert "Stopped after 2 seconds" in r["cells"][0]["error"]
    assert r["cells"][1]["skipped"]
    again = km.run(1, "nb", first["kernel_id"], [], [cell("d", "z")])
    assert again["cells"][0]["display"] == "7" and not again["fresh"]


def test_stop_button_interrupts_a_running_cell(km):
    first = km.run(1, "nb", None, [], [cell("a", "w = 3")])
    timer = threading.Timer(1.0, lambda: km.interrupt(1, "nb"))
    timer.start()
    t0 = time.monotonic()
    r = km.run(1, "nb", first["kernel_id"], [], [cell("b", "import time\nwhile True:\n    time.sleep(0.05)")])
    assert time.monotonic() - t0 < 10
    assert "KeyboardInterrupt" in r["cells"][0]["error"]
    assert km.run(1, "nb", first["kernel_id"], [], [cell("c", "w")])["cells"][0]["display"] == "3"


def test_restart_forgets_variables_and_a_crash_is_reported(km):
    first = km.run(1, "nb", None, [], [cell("a", "v = 1")])
    assert km.shutdown(1, "nb") == 1
    r = km.run(1, "nb", first["kernel_id"], [], [cell("b", "v")])
    assert r["fresh"] and "NameError" in r["cells"][0]["error"]
    dead = km.run(1, "nb", r["kernel_id"], [], [cell("c", "import os\nos._exit(3)")])
    assert dead["died"] and "kernel stopped" in dead["cells"][0]["error"]
    assert km.get(1, "nb") is None


def test_inspect_a_variable(km):
    km.run(1, "nb", None, [], [cell("a", "items = [1, 2, 3]\ndef f():\n    pass\nimport math")])
    info = km.inspect(1, "nb", "items")
    assert info["type"] == "list" and info["size"] == "3" and info["text"] == "[1, 2, 3]"
    assert "error" in km.inspect(1, "nb", "nope")
    names = {v["name"]: v["type"] for v in km.run(1, "nb", None, [], [cell("b", "0")])["vars"]}
    assert "math" not in names                        # modules are left out, like %whos


def test_idle_kernels_are_reaped_and_users_are_capped(km, monkeypatch):
    km.run(1, "one", None, [], [cell("a", "1")])
    km.run(1, "two", None, [], [cell("a", "1")])
    km.run(1, "three", None, [], [cell("a", "1")])          # a learner keeps at most two kernels
    assert {k[1] for k in km.kernels} == {"two", "three"}
    monkeypatch.setattr(kmod.settings, "notebook_kernels_max", 2)
    km.run(2, "x", None, [], [cell("a", "1")])               # the cap closes the least recently used one
    assert len(km.kernels) == 2 and (1, "two") not in km.kernels
    assert km.reap(now=time.monotonic() + kmod.settings.notebook_kernel_idle_seconds + 1) == 2
    assert km.kernels == {}


def test_jupyter_style_outputs_magics_and_help(km):
    r = km.run(1, "nb", None, [], [
        cell("a", "import pandas as pd\nprint('before')\ndf = pd.DataFrame({'x': [1, 2], 'y': ['a', 'b']})\ndisplay(df)\nprint('after')\ndf.x.sum()"),
        cell("b", "%timeit -n 5 -r 2 sum(range(10))\nfiles = !echo one; echo two\nfiles"),
        cell("c", "%%writefile notes.txt\nhello"),
        cell("d", "def f(n):\n    return 1 / n\n\nf(0)"),
        cell("e", "len?"),
        cell("g", "x = ("),
    ])
    a, b, c, d, e, g = r["cells"]
    assert [o["type"] for o in a["outputs"]] == ["stream", "display", "stream", "result"]          # in order, like Jupyter
    assert a["outputs"][1]["table"]["columns"] == ["x", "y"] and a["outputs"][1]["table"]["shape"] == [2, 2]
    assert a["outputs"][3]["text"] == "3" and a["display"] == "3"                                    # the classic fields too
    assert "per loop (mean ± std. dev. of 2 runs, 5 loops each)" in b["stdout"] and b["display"] == "['one', 'two']"
    assert "Writing notes.txt" in c["stdout"]
    tb = d["outputs"][-1]["traceback"]
    assert d["error"].startswith("ZeroDivisionError") and "Cell In[4], line 4" in tb and "----> 2     return 1 / n" in tb
    assert e["outputs"][0].get("help") and "Signature: len(obj, /)" in e["outputs"][0]["text"]
    assert g["outputs"][0]["traceback"].startswith("  Cell In[6], line 1") and "SyntaxError" in g["error"]
    assert any(x["path"] == "notes.txt" and x["text"] == "hello\n" for x in r["files"])           # a file a cell wrote


def test_the_notebook_files_are_synced_and_importable(km):
    files = [{"path": "helpers.py", "content": "def greet(n):\n    return f'Hi {n}'\n"},
             {"path": "pkg/__init__.py", "content": ""}, {"path": "pkg/consts.py", "content": "N = 5\n"}]
    r = km.run(1, "nb", None, [], [cell("a", "from helpers import greet\nfrom pkg.consts import N\ngreet('A'), N")], files, [])
    assert r["cells"][0]["display"] == "('Hi A', 5)"
    listed = {x["path"]: x for x in r["files"]}
    assert "helpers.py" in listed and "text" not in listed["helpers.py"]       # the browser has it already
    assert listed["data/students.csv"]["readonly"] and "pkg" in r["dirs"]
    # an edited module is imported fresh; a deleted file goes away; files the kernel made are kept ("keep")
    files[0]["content"] = "def greet(n):\n    return f'Hello {n}'\n"
    r2 = km.run(1, "nb", r["kernel_id"], [], [cell("b", "import os\nfrom helpers import greet\ngreet('B'), sorted(n for n in os.listdir('.') if not n.startswith('.'))")],
                files[:1], [])
    assert r2["cells"][0]["display"] == "('Hello B', ['data', 'helpers.py'])"
    # Tab completion and Shift+Tab help come from the live kernel
    assert {"label": "greet", "type": "function", "detail": "function", "boost": 2} in km.ask(1, "nb", {"op": "complete", "code": "gre", "pos": 3})["result"]["options"]
    assert km.ask(1, "nb", {"op": "complete", "code": "open('data/st", "pos": 13})["result"]["options"][0]["label"] == "students.csv"
    doc = km.ask(1, "nb", {"op": "doc", "code": "greet(", "pos": 6})
    assert doc["signature"] == "greet(n)" and doc["file"] == "helpers.py"


def test_input_pauses_the_cell_and_the_answer_continues_it(km):
    r = km.run(1, "nb", None, [], [cell("a", "print('hi')"), cell("b", "name = input('Name? ')\nage = input('Age? ')\nprint(name, int(age) + 1)"), cell("c", "name")])
    assert r["waiting"] == {"id": "b", "prompt": "Name? ", "password": False}
    assert [c["id"] for c in r["cells"]] == ["a", "b"] and r["cells"][0]["stdout"] == "hi\n" and r["cells"][1]["pending"]
    assert km.ask(1, "nb", {"op": "complete", "code": "na", "pos": 2}) is None, "a paused kernel answers no questions"
    r = km.answer(1, "nb", "Asha")
    assert r["waiting"]["prompt"] == "Age? " and r["cells"][-1]["outputs"][0]["text"] == "Name? Asha\n"
    r = km.answer(1, "nb", "30")
    assert "waiting" not in r and [c["id"] for c in r["cells"]] == ["a", "b", "c"]
    assert r["cells"][1]["stdout"] == "Name? Asha\nAge? 30\nAsha 31\n" and r["cells"][2]["display"] == "'Asha'"


def test_input_can_be_cancelled_and_is_off_while_replaying(km):
    r = km.run(1, "nb", None, [], [cell("a", "import getpass\npw = getpass.getpass()")])
    assert r["waiting"]["password"] and r["waiting"]["prompt"] == "Password: "
    r = km.answer(1, "nb", "", cancel=True)
    assert "KeyboardInterrupt" in r["cells"][0]["error"]
    with pytest.raises(kmod.SubmissionError):
        km.answer(1, "nb", "late")
    r = km.run(1, "nb", "gone", [cell("s", "x = input()")], [cell("t", "1 + 1")])
    assert r["setup_errors"] == 1 and r["cells"][0]["display"] == "2", "replayed cells can't ask for input"
    km.run(1, "nb", r["kernel_id"], [], [cell("u", "input('?')")])
    r = km.run(1, "nb", r["kernel_id"], [], [cell("v", "40 + 2")])
    assert r["cells"][0]["display"] == "42", "a new run cancels a prompt left waiting"


def test_an_empty_run_starts_the_kernel_and_replay_still_happens(km):
    r = km.run(1, "nb", None, [], [])
    assert r["fresh"] and r["cells"] == [] and r["kernel_id"]
    r = km.run(1, "nb", r["kernel_id"], [cell("a", "z = 7")], [cell("b", "z * 6")], replay=True)
    assert not r["fresh"] and r["cells"][0]["display"] == "42"


def test_a_kernel_that_dies_on_start_says_why_in_the_server_log(km, monkeypatch, caplog):
    monkeypatch.setattr(kmod, "KERNEL", "import sys\nsys.stderr.write('ImportError: no module named boom')\nsys.exit(3)\n")
    with caplog.at_level("WARNING", logger="skillforge.kernel"), pytest.raises(kmod.SubmissionError, match="didn't start"):
        km.run(1, "nb", None, [], [cell("a", "x = 1")])
    assert "exit code 3" in caplog.text and "no module named boom" in caplog.text
