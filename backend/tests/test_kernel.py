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
