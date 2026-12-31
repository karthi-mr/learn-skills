"""The step-through visualizer's tracer: steps, frames, objects numbered the same in every step, output so far, and
the limits (steps, time, errors) — run in the real sandbox like any learner code."""
from app.grader.service import TRACE_MAX_STEPS, trace_python

PROGRAM = '''class Node:
    def __init__(self, v):
        self.v = v
        self.next = None

def total(xs):
    s = 0
    for x in xs:
        s += x
    return s

nums = [3, 1, 2]
d = {"a": nums}
n = Node(5)
n.next = Node(6)
print(total(nums))
'''


def _frame(step, name):
    return next(f for f in step["frames"] if f["name"] == name)


def _var(frame, name):
    return dict((k, v) for k, v in frame["vars"])[name]


def test_steps_frames_objects_and_output():
    r = trace_python(PROGRAM)
    assert r["error"] is None and r["stdout"] == "6\n"
    steps = r["steps"]
    assert steps[0]["line"] == 1 and steps[0]["frames"][0]["name"] == "Global frame"
    # inside total(): two frames, the list is the same object (same number) as the global `nums`
    inside = next(s for s in steps if len(s["frames"]) == 2 and s["frames"][1]["name"] == "total")
    xs = _var(inside["frames"][1], "xs")
    assert xs == _var(_frame(inside, "Global frame"), "nums") and "r" in xs
    assert inside["heap"][str(xs["r"])]["items"] == [{"p": "3"}, {"p": "1"}, {"p": "2"}]
    # the return from total() carries its value
    ret = next(s for s in steps if s["event"] == "return" and s["frames"][-1]["name"] == "total")
    assert ret["ret"] == {"p": "6"}
    # the dict points at the list; the Node's attributes are shown, and n.next points at the second Node
    last = steps[-1]
    g = _frame(last, "Global frame")
    d = last["heap"][str(_var(g, "d")["r"])]
    assert d["type"] == "dict" and d["pairs"][0][1] == _var(g, "nums")
    node = last["heap"][str(_var(g, "n")["r"])]
    assert node["type"] == "Node" and node["obj"] == 1
    nxt = dict((k["p"], v) for k, v in node["pairs"])["next"]
    assert last["heap"][str(nxt["r"])]["type"] == "Node"
    # output so far: nothing until the print runs
    assert steps[0]["out"] == 0 and r["stdout"][: last["out"]] == "6\n"


def test_object_numbers_start_at_one_and_stay_put():
    r = trace_python("a = [1]\nb = {'k': 2}\na.append(3)\n")
    numbers = [v["r"] for s in r["steps"] for f in s["frames"] for _, v in f["vars"] if "r" in v]
    assert min(numbers) == 1 and set(numbers) == {1, 2}
    end = r["steps"][-1]["heap"]
    assert end["1"]["items"] == [{"p": "1"}, {"p": "3"}]


def test_errors_and_limits():
    assert trace_python("def f(:\n  pass")["error"].startswith("SyntaxError")
    r = trace_python("x = 1\nprint(1 / 0)\n")
    assert r["error"] == "ZeroDivisionError: division by zero"
    assert any(s.get("exc", "").startswith("ZeroDivisionError") for s in r["steps"])
    long = trace_python("t = 0\nfor i in range(100000):\n    t += i\n")
    assert len(long["steps"]) == TRACE_MAX_STEPS and "Stopped after" in long["stopped"]
    assert trace_python("while True:\n    pass\n")["stopped"]


def test_input_and_big_values_are_trimmed():
    r = trace_python("name = input()\nbig = list(range(100))\ns = 'x' * 500\n", stdin="Asha\n")
    g = r["steps"][-1]["frames"][0]
    assert _var(g, "name") == {"p": "'Asha'", "s": 1}
    big = r["steps"][-1]["heap"][str(_var(g, "big")["r"])]
    assert len(big["items"]) == 40 and big["more"] == 60
    assert len(_var(g, "s")["p"]) <= 80


def test_the_learner_cannot_fake_the_result_line():
    r = trace_python("import sys\nsys.__stdout__.write('\\x1efake\\x1f{\"steps\": []}\\n')\nx = 1\n")
    assert r["steps"] and r["error"] is None


def test_other_files_are_stepped_into():
    files = [{"name": "utils.py", "content": "def double(x):\n    y = x * 2\n    return y\n"},
             {"name": "pkg/helpers.py", "content": "NAME = 'helpers'\n"}]
    r = trace_python("from utils import double\nfrom pkg.helpers import NAME\nprint(double(21), NAME)\n", files=files)
    assert r["error"] is None and r["stdout"] == "42 helpers\n"
    inside = next(s for s in r["steps"] if s["file"] == "utils.py" and s["frames"][-1]["name"] == "double")
    assert inside["frames"][0]["file"] == "main.py" and inside["frames"][-1]["file"] == "utils.py"
    assert any(s["file"] == "pkg/helpers.py" for s in r["steps"])          # its module code ran, stepped too
    assert all(s["file"] in {"main.py", "utils.py", "pkg/helpers.py"} for s in r["steps"])


def test_setup_runs_first_and_is_not_stepped():
    r = trace_python("total = sum(nums)\nprint(total)\n", setup="nums = [1, 2, 3]\nprint('earlier cell')\n")
    assert r["error"] is None and r["stdout"] == "6\n"                    # the earlier cell's print isn't shown
    assert [s["line"] for s in r["steps"] if s["event"] == "line"] == [1, 2]
    g = r["steps"][0]["frames"][0]
    assert "nums" in dict(g["vars"])                                       # but its variables are there
    bad = trace_python("print(x)\n", setup="x = 1 / 0\n")
    assert bad["steps"] == [] and bad["error"].startswith("An earlier cell failed") and "ZeroDivisionError" in bad["error"]


def test_notebook_traces_can_read_the_sample_data():
    r = trace_python("rows = open('data/sales.csv').read().splitlines()\nprint(len(rows) > 1)\n", sample_data=True)
    assert r["error"] is None and r["stdout"] == "True\n"
    assert "FileNotFoundError" in trace_python("open('data/sales.csv')\n")["error"]


# ---- JavaScript, TypeScript, Bash and Redis use the same step format ----

def _vars(step):
    return dict(step["frames"][-1]["vars"])


def test_flask_names_that_only_exist_during_a_request():
    code = ("from flask import Flask, current_app, g, request, session\n"
            "app = Flask(__name__)\n"
            "@app.get('/hi')\ndef hi():\n    name = request.args['name']\n    return {'hello': name}\n"
            "print(app.test_client().get('/hi?name=Asha').get_json())\n")
    r = trace_python(code)
    assert r["error"] is None and r["stdout"] == "{'hello': 'Asha'}\n"
    assert "hi" in {s["frames"][-1]["name"] for s in r["steps"]}         # stepped into the view
    assert "unbound" in dict(r["steps"][-1]["frames"][0]["vars"])["request"]["p"]


def test_javascript_steps_into_functions_with_objects_and_return_values():
    from app.grader.service import trace_javascript

    r = trace_javascript("const nums = [3, 1, 2]\nfunction total(list) {\n  let sum = 0\n  for (const n of list) {\n    sum += n\n  }\n"
                         "  return sum\n}\nconst t = total(nums)\nconsole.log('total', t)\nconst m = new Map([['a', 1]])\n")
    assert r["error"] is None and r["stdout"] == "total 6\n" and r["entry"] == "main.mjs"
    inside = [s for s in r["steps"] if s["frames"][-1]["name"] == "total"]
    assert inside and [f["name"] for f in inside[0]["frames"]] == ["Global frame", "total"]
    assert [(_vars(s)["n"]["p"], _vars(s)["sum"]["p"]) for s in inside if s["line"] == 5] == [("3", "0"), ("1", "3"), ("2", "4")]
    ret = next(s for s in r["steps"] if s["event"] == "return")
    assert ret["ret"] == {"p": "6"}
    last = r["steps"][-1]
    heap = last["heap"]
    assert heap[str(_vars(last)["nums"]["r"])]["items"] == [{"p": "3"}, {"p": "1"}, {"p": "2"}]
    assert heap[str(_vars(last)["m"]["r"])]["type"] == "Map"
    assert "t" not in _vars(r["steps"][0])                    # const before its line runs: not shown


def test_typescript_lines_map_back_to_the_ts_files():
    from app.grader.service import trace_javascript

    files = [{"name": "utils.ts", "content": "export function double(n: number): number {\n  const d = n * 2\n  return d\n}\n"}]
    r = trace_javascript("import { double } from './utils'\nconst x: number = double(4)\nconsole.log(x)\n", files=files, typescript=True)
    assert r["error"] is None and r["stdout"] == "8\n" and r["entry"] == "main.ts"
    assert ("utils.ts", 2) in {(s["file"], s["line"]) for s in r["steps"]}
    assert {s["file"] for s in r["steps"]} == {"main.ts", "utils.ts"}


def test_javascript_errors_and_endless_loops():
    from app.grader.service import trace_javascript

    bad = trace_javascript("const a = 1\nnull.x\n")
    assert bad["error"].startswith("TypeError") and bad["steps"]
    endless = trace_javascript("let i = 0\nwhile (true) {\n  i++\n}\n")
    assert endless["stopped"] and len(endless["steps"]) == 400


def test_bash_steps_with_functions_arrays_and_sourced_files():
    from app.grader.service import trace_shell

    code = ('nums=(3 1 2)\ndeclare -A ages=([asha]=30)\ndeclare -i total=0\nadd() {\n  local n=$1\n  total+=n\n}\n'
            'for n in "${nums[@]}"; do\n  add "$n"\ndone\necho "total=$total"\n')
    r = trace_shell(code)
    assert r["error"] is None and r["stdout"] == "total=6\n" and r["entry"] == "main.sh"
    assert any([f["name"] for f in s["frames"]] == ["Global frame", "add"] for s in r["steps"])
    last = _vars(r["steps"][-1])
    assert last["total"] == {"p": "6"} and "FUNCNAME" not in last and "PATH" not in last
    assert r["steps"][-1]["heap"][str(last["nums"]["r"])]["items"] == [{"p": '"3"', "s": 1}, {"p": '"1"', "s": 1}, {"p": '"2"', "s": 1}]
    assert r["steps"][-1]["heap"][str(last["ages"]["r"])]["type"] == "associative array"
    lib = trace_shell("source lib.sh\nhello world\n", files=[{"name": "lib.sh", "content": 'hello() {\n  echo "hello $1"\n}\n'}])
    assert lib["stdout"] == "hello world\n" and ("lib.sh", "hello") in {(s["file"], s["frames"][-1]["name"]) for s in lib["steps"]}
    assert trace_shell("echo hi\nexit 3\n")["error"] == "The script ended with exit code 3."


def test_redis_steps_show_every_key_after_each_command():
    from app.redis_cli import trace_commands

    r = trace_commands("SET name Asha\nRPUSH queue a b c\nHSET user:1 name Asha\nEXPIRE name 60\nLPOP queue\n")
    assert r["error"] is None and r["entry"] == "commands.redis" and [s["line"] for s in r["steps"]] == [1, 2, 3, 4, 5]
    last = r["steps"][-1]
    keys = dict(last["frames"][0]["vars"])
    assert keys["name  ⏱ 60s"] == {"p": '"Asha"', "s": 1}
    assert last["heap"][str(keys["queue"]["r"])]["items"] == [{"p": '"b"', "s": 1}, {"p": '"c"', "s": 1}]
    assert r["stdout"].endswith('LPOP queue\n"a"\n') and "\x1e" not in r["stdout"]
    assert r["steps"][0]["out"] == len("127.0.0.1:6379> SET name Asha\nOK\n")
