"""The MongoDB Playground: run mongosh commands on a real MongoDB server, and show them as mongosh does.

Every run starts its own empty server in the sandbox (grader/mongo_run.py) and pipes the commands into the real
mongosh. mongosh doesn't echo what it reads, so its prompt is replaced by a marker, and the commands are put back
into the transcript here. For the step-through visualizer the prompt also reports every collection's documents.
"""

from __future__ import annotations

import json
import re
import secrets
import subprocess
import time
from typing import Any

from .grader.service import (
    MONGO_EXTRA_SECONDS,
    TRACE_MAX_BYTES,
    _cleanup,
    _new_tmp,
    _run,
    _sandbox_env,
    mongo_slot,
    with_mongo,
)

SECONDS = 15
MAX_DOCS, MAX_COLLECTIONS = 12, 12
CHAINED = re.compile(r"^\s*\.\s*[A-Za-z_$]")            # `  .sort({n: 1})`: goes on from the line above
CONTINUES = "| "                                        # mongosh's prompt inside an unfinished command

# The first line mongosh gets. The prompt runs after every command.
PROMPT = """prompt = () => %(mark)s + db.getName() + "\\x1f" + (%(viz)s ? (() => { try { return EJSON.stringify(\
db.getCollectionInfos().filter((c) => !c.name.startsWith("system.")).slice(0, %(cols)d).map((c) => ({ name: c.name, type: c.type,\
 count: db.getCollection(c.name).countDocuments({}), docs: db.getCollection(c.name).find().limit(%(docs)d).toArray() }))) }\
 catch (e) { return "[]" } })() : "") + "\\x1f\""""


def _pieces(code: str) -> list[tuple[int, list[str]]]:
    """(first line number, source lines) for every line mongosh gets: chained calls are joined to the line above."""
    out: list[tuple[int, list[str]]] = []
    for number, line in enumerate(code.replace("\r\n", "\n").split("\n"), start=1):
        if CHAINED.match(line) and out and out[-1][1][-1].strip():
            out[-1][1].append(line)
        else:
            out.append((number, [line]))
    return out


def _joined(lines: list[str]) -> str:
    """One physical line. A comment at the end of a line would swallow the rest, so it goes."""
    if len(lines) == 1:
        return lines[0]
    return " ".join(re.sub(r"(^|\s)//.*$", "", line).rstrip() for line in lines)


def _execute(code: str, viz: bool) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Run the commands. Returns the commands ({line, source, output, db, collections}) and the run result."""
    mark = "\x1e" + secrets.token_hex(8)
    first = PROMPT % {"mark": json.dumps(mark), "viz": "true" if viz else "false", "docs": MAX_DOCS, "cols": MAX_COLLECTIONS}
    pieces = _pieces(code)
    stdin = first + "\n" + "".join(_joined(lines) + "\n" for _, lines in pieces)
    tmp = _new_tmp("mg_")
    started = time.perf_counter()
    stderr, exit_code = "", 0
    try:
        cmd = with_mongo(tmp, ["sh", "-c", 'exec mongosh --quiet --norc "$MONGODB_URI"'])
        try:
            with mongo_slot():
                proc = _run(cmd, cwd=tmp, env=_sandbox_env(tmp), input=stdin, timeout=SECONDS + MONGO_EXTRA_SECONDS)
            text, stderr, exit_code = proc.stdout, proc.stderr, proc.returncode
        except subprocess.TimeoutExpired as exc:
            text = exc.stdout.decode("utf-8", "replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            stderr, exit_code = "⏱️ Stopped: the commands took too long (infinite loop?)", -1
    finally:
        _cleanup(tmp)

    states = []                                         # after the prompt line itself, then after every command
    for part in text.split(mark)[1:]:
        name, _, rest = part.partition("\x1f")
        collections, _, output = rest.partition("\x1f")
        states.append((name, collections, output))
    commands: list[dict[str, Any]] = []
    position = 0
    for i, (name, _, output) in enumerate(states):
        if position >= len(pieces):
            break
        taken = 1
        while output.startswith(CONTINUES) and position + taken < len(pieces):
            output, taken = output[len(CONTINUES):], taken + 1
        used = pieces[position:position + taken]
        position += taken
        source = "\n".join(line for _, lines in used for line in lines)
        after = states[i + 1] if i + 1 < len(states) else None
        if not source.strip():
            continue
        commands.append({"line": used[0][0], "source": source, "output": output.strip("\n"), "db": name,
                         "after": after[0] if after else name, "collections": after[1] if after else ""})
    if not states and not stderr:
        stderr, exit_code = text.strip()[-500:] or "MongoDB didn't answer. Try again in a moment.", exit_code or 1
    return commands, {"stderr": stderr[-8000:], "exit_code": exit_code,
                      "duration_ms": round((time.perf_counter() - started) * 1000)}


def _entry(command: dict[str, Any]) -> str:
    """One command and its reply, as in the mongosh window. Comment lines stay, without a prompt."""
    lines = command["source"].split("\n")
    if all(not line.strip() or line.strip().startswith("//") for line in lines):
        return "\n".join(line.strip() for line in lines) + "\n"
    shown = f"{command['db']}> " + "\n".join([lines[0], *("  " + line for line in lines[1:])])
    return shown + "\n" + (command["output"] + "\n" if command["output"] else "")


def run_commands(code: str) -> dict[str, Any]:
    """Run the commands in `code` and return the usual run result (stdout holds the mongosh style transcript)."""
    commands, result = _execute(code, viz=False)
    return {"stdout": "".join(map(_entry, commands))[-20000:], **result}


def _short(value: Any) -> str:
    """A nested value as mongosh writes it, cut to one line."""
    def show(v: Any) -> str:
        if isinstance(v, dict):
            if len(v) == 1:
                kind, inner = next(iter(v.items()))
                if kind == "$oid":
                    return f"ObjectId('{inner}')"
                if kind == "$date":
                    return f"ISODate('{inner}')" if isinstance(inner, str) else f"Date({json.dumps(inner)})"
                if kind in ("$numberDecimal", "$numberLong"):
                    return f"{'Decimal128' if kind == '$numberDecimal' else 'Long'}('{inner}')"
            return "{ " + ", ".join(f"{k}: {show(x)}" for k, x in v.items()) + " }" if v else "{}"
        if isinstance(v, list):
            return "[ " + ", ".join(map(show, v)) + " ]" if v else "[]"
        return json.dumps(v, ensure_ascii=False)
    text = show(value)
    return text if len(text) <= 90 else text[:89] + "…"


def trace_commands(code: str) -> dict[str, Any]:
    """The step-through visualizer for MongoDB: one step per command, with every collection's documents after it."""
    commands, result = _execute(code, viz=True)
    steps: list[dict[str, Any]] = []
    numbers: dict[str, int] = {}
    transcript, size = "", 0
    for command in commands:
        entry = _entry(command)
        transcript += entry
        if not command["output"] and entry.lstrip().startswith("//"):
            continue
        try:
            collections = json.loads(command["collections"] or "[]")
        except ValueError:
            collections = []
        size += len(command["collections"])
        if size > TRACE_MAX_BYTES:
            break
        heap: dict[str, Any] = {}
        variables: list[list[Any]] = []

        def number(key: str) -> int:
            return numbers.setdefault(key, len(numbers) + 1)

        for c in collections:
            base = f"{command['after']}.{c['name']}"
            oid, items = number(base), []
            for doc in c["docs"]:
                did = number(f"{base}/{json.dumps(doc.get('_id'), sort_keys=True)}")
                heap[str(did)] = {"type": "document", "obj": 1, "more": 0,
                                  "pairs": [[{"p": k, "s": 0}, {"p": _short(v), "s": 1 if isinstance(v, str) else 0}]
                                            for k, v in doc.items()]}
                items.append({"r": did})
            heap[str(oid)] = {"type": f"{c['type']} {c['name']}", "items": items, "more": max(0, c["count"] - len(items))}
            variables.append([f"{c['name']} ({c['count']})", {"r": oid}])
        steps.append({"event": "line", "line": command["line"], "file": "commands.mongodb", "heap": heap, "out": len(transcript),
                      "frames": [{"name": f"Database {command['after']}", "plain": 1, "line": command["line"], "vars": variables,
                                  "note": "No collections yet: db.books.insertOne({…}) makes one."}]})
    error = None if result["exit_code"] == 0 else (result["stderr"].strip().splitlines()[-1:] or ["The commands didn't finish."])[0]
    return {"steps": steps[:400], "stdout": transcript[-20000:], "error": error and error[:500], "stopped": None, "entry": "commands.mongodb"}
