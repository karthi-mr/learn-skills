"""MongoDB for learners: every run has a private, real server; commands are shown as mongosh shows them."""
import shutil

import pytest

from app.grader.service import MONGO_MAX_MEMORY_BYTES, run_python, trace_python, uses_mongo
from app.mongo_cli import run_commands, trace_commands

pytestmark = pytest.mark.skipif(not shutil.which("mongod"), reason="needs MongoDB (it's in the backend image)")


def _out(code: str) -> str:
    result = run_commands(code)
    assert result["exit_code"] == 0, result
    return result["stdout"]


def test_commands_and_replies_like_mongosh():
    out = _out('// my books\nuse shop\ndb.books.insertOne({ _id: 1, title: "Dune" })\n\n'
               'db.books.find(\n  { title: "Dune" }\n)\ndb.books.find({}, { title: 1 })\n  .sort({ _id: 1 })  // chained\n  .limit(1)\n'
               'db.books.nope()\nshow collections\n')
    assert out.splitlines() == [
        "// my books",
        "test> use shop", "switched to db shop",
        'shop> db.books.insertOne({ _id: 1, title: "Dune" })', "{ acknowledged: true, insertedId: 1 }",
        "shop> db.books.find(", '    { title: "Dune" }', "  )", "[ { _id: 1, title: 'Dune' } ]",
        "shop> db.books.find({}, { title: 1 })", "    .sort({ _id: 1 })  // chained", "    .limit(1)", "[ { _id: 1, title: 'Dune' } ]",
        "shop> db.books.nope()", "Uncaught ", "TypeError: db.books.nope is not a function",
        "shop> show collections", "books",
    ]


def test_it_is_a_real_server_and_every_run_starts_empty():
    out = _out('db.t.insertOne({ n: 1 })\nconst s = db.getMongo().startSession()\ns.startTransaction()\n'
               's.getDatabase("test").t.insertOne({ n: 2 })\ns.abortTransaction()\nprint("left:", db.t.countDocuments())\n'
               'db.t.find({ n: 1 }).explain().queryPlanner.winningPlan.stage\n')
    assert "left: 1" in out and "COLLSCAN" in out
    assert _out("print(db.t.countDocuments())").endswith("\n0\n")


def test_steps_show_the_documents_after_each_command():
    r = trace_commands('// start\ndb.t.insertOne({ _id: 1, tags: ["a"] })\ndb.t.updateOne({ _id: 1 }, { $set: { n: 5 } })\n')
    assert r["error"] is None and [s["line"] for s in r["steps"]] == [2, 3]
    first, last = r["steps"]
    [[name, ref]] = last["frames"][0]["vars"]
    assert name == "t (1)" and last["heap"][str(ref["r"])]["type"] == "collection t"
    doc = str(last["heap"][str(ref["r"])]["items"][0]["r"])
    assert [k["p"] for k, _ in first["heap"][doc]["pairs"]] == ["_id", "tags"]
    assert [v["p"] for _, v in last["heap"][doc]["pairs"]] == ["1", '[ "a" ]', "5"]


def test_python_code_finds_its_own_server():
    code = ('import os\nfrom pymongo import MongoClient\ndb = MongoClient(os.environ["MONGODB_URI"]).shop\n'
            'db.books.insert_one({"_id": 1})\nn = db.books.count_documents({})\nprint(n)\n')
    for _ in range(2):
        assert run_python(code)["stdout"] == "1\n"
    steps = trace_python(code)["steps"]
    assert ["db", {"p": "Database"}] in steps[-1]["frames"][0]["vars"]
    wrong = run_python("from pymongo import MongoClient\nMongoClient(serverSelectionTimeoutMS=100).a.b.find_one()\n")
    assert 'os.environ["MONGODB_URI"]' in wrong["stderr"]


def test_the_server_may_reserve_more_memory_than_learners_code():
    """mongod needs over 1 GB of address space on Intel and AMD; the code it runs beside keeps the sandbox's limit."""
    from app.config import get_settings
    limit = get_settings().sandbox_max_memory_bytes
    out = run_python('import os, resource, pathlib\nos.environ["MONGODB_URI"]\nprint(*resource.getrlimit(resource.RLIMIT_DATA))\n'
                     'pid = next(p.name for p in pathlib.Path("/proc").glob("[0-9]*") if (p / "comm").read_text().strip() == "mongod" and p.stat().st_uid == os.getuid())\n'
                     'print(next(x for x in open(f"/proc/{pid}/limits") if x.startswith("Max data")).split()[3])\n')
    assert out["stdout"].split()[:2] == [str(limit)] * 2, out
    assert int(out["stdout"].split()[2]) == MONGO_MAX_MEMORY_BYTES


def test_only_code_that_uses_mongodb_starts_a_server():
    assert uses_mongo("x = 1", "from pymongo import MongoClient") and uses_mongo('os.environ["MONGODB_URI"]')
    assert not uses_mongo("print('mongo')", "import redis")


def test_several_learners_at_once_each_have_their_own_server():
    from concurrent.futures import ThreadPoolExecutor

    with ThreadPoolExecutor(4) as pool:
        outs = list(pool.map(lambda i: _out(f"db.t.insertOne({{ _id: {i} }})\ndb.t.find()"), range(4)))
    assert [o.splitlines()[-1] for o in outs] == [f"[ {{ _id: {i} }} ]" for i in range(4)]
