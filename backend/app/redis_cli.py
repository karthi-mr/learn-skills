"""The Redis Playground: run Redis commands, one per line, and print the replies like redis-cli.

The commands run in the same sandbox as the Python Playground, against fakeredis (Redis in memory), on one connection
so MULTI/EXEC and WATCH work. Every run starts from an empty server. The runner below is ours; the learner's commands
reach it only as stdin, so it never executes them as Python.
"""

from __future__ import annotations

import json
import secrets
from typing import Any

from .grader.service import run_python

RUNNER = r'''
import json
import shlex
import sys

import fakeredis
from redis.exceptions import ResponseError

PROMPT = "127.0.0.1:6379> "
STATUS = {"OK", "PONG", "QUEUED"}
BLOCKING = {"BLPOP", "BRPOP", "BLMOVE", "BRPOPLPUSH", "BZPOPMIN", "BZPOPMAX", "BLMPOP", "BZMPOP"}
REFUSED = {
    "SUBSCRIBE": "SUBSCRIBE waits for messages forever here; PUBLISH still works and returns how many subscribers got it",
    "PSUBSCRIBE": "PSUBSCRIBE waits for messages forever here; PUBLISH still works",
    "SSUBSCRIBE": "SSUBSCRIBE waits for messages forever here",
    "MONITOR": "MONITOR streams forever, so it isn't available here",
    "SHUTDOWN": "this playground's server can't be shut down",
    "DEBUG": "DEBUG isn't available here",
}
MAX_COMMANDS = 500
VIZ = None              # the visualizer's marker: after every command, the whole keyspace as one JSON line
MAX_KEYS = 30
MAX_ITEMS = 40


def keyspace(client):
    """Every key (the first 30, sorted) with its type, value and time to live, for the step-through visualizer."""
    out = []
    for key in sorted(client.keys("*"))[:MAX_KEYS]:
        kind = text(client.type(key))
        ttl = client.pttl(key)
        if kind == "string":
            value, size = text(client.get(key)), None
        elif kind == "list":
            value, size = [text(v) for v in client.lrange(key, 0, MAX_ITEMS - 1)], client.llen(key)
        elif kind == "set":
            value, size = sorted(text(v) for v in client.smembers(key))[:MAX_ITEMS], client.scard(key)
        elif kind == "hash":
            items = sorted((text(k), text(v)) for k, v in client.hgetall(key).items())
            value, size = items[:MAX_ITEMS], len(items)
        elif kind == "zset":
            value, size = [[text(m), s] for m, s in client.zrange(key, 0, MAX_ITEMS - 1, withscores=True)], client.zcard(key)
        else:
            value, size = None, None
        out.append({"key": text(key), "type": kind, "ttl": ttl, "value": value, "size": size})
    return out


def text(value):
    return value.decode("utf-8", "replace") if isinstance(value, bytes) else str(value)


def quoted(value):
    s = text(value)
    return '"' + s.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") + '"'


def render(reply, command):
    """A reply as redis-cli prints it: lines indented relative to where the reply starts."""
    if reply is None:
        return ["(nil)"]
    if isinstance(reply, Exception):                     # one failed command inside EXEC
        message = str(reply)
        return ["(error) " + (message if message[:1].isupper() else "ERR " + message)]
    if isinstance(reply, bool):
        return ["(integer) " + ("1" if reply else "0")]
    if isinstance(reply, int):
        return ["(integer) " + str(reply)]
    if isinstance(reply, float):
        return ['"' + repr(reply) + '"']
    if isinstance(reply, (bytes, str)):
        s = text(reply)
        if s in STATUS or command == "TYPE":
            return [s]
        return [quoted(s)]
    if isinstance(reply, dict):
        reply = [x for kv in reply.items() for x in kv]
    if isinstance(reply, (list, tuple, set)):
        items = list(reply)
        if not items:
            return ["(empty array)"]
        width = len(str(len(items)))
        lines = []
        for n, item in enumerate(items, start=1):
            label = f"{n:>{width}}) "
            sub = render(item, command)
            lines.append(label + sub[0])
            lines.extend(" " * len(label) + line for line in sub[1:])
        return lines
    return [quoted(reply)]


def main():
    server = fakeredis.FakeServer()
    client = fakeredis.FakeRedis(server=server, protocol=2)      # RESP2: the replies redis-cli shows by default
    conn = client.connection_pool.get_connection()
    count = 0
    for number, raw in enumerate(sys.stdin.read().splitlines(), start=1):
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        count += 1
        if count > MAX_COMMANDS:
            print(f"(stopped after {MAX_COMMANDS} commands)")
            break
        try:
            print(PROMPT + line)
            try:
                args = shlex.split(line, posix=True)
            except ValueError as exc:
                print(f"(error) line {number}: {exc} (check your quotes)")
                continue
            name = args[0].upper()
            if name in REFUSED:
                print(f"(error) {REFUSED[name]}")
                continue
            if name in BLOCKING and args[-1] in ("0", "0.0"):
                print("(error) a timeout of 0 would wait forever here; use a timeout such as 1")
                continue
            try:
                conn.send_command(*args)
                reply = conn.read_response()
            except ResponseError as exc:
                message = str(exc)
                print("(error) " + (message if message[:1].isupper() else "ERR " + message))
                continue
            except Exception as exc:  # noqa: BLE001 - anything fakeredis can't do is shown like a server error
                print(f"(error) ERR {exc}")
                continue
            for out in render(reply, name):
                print(out)
        finally:
            if VIZ:
                print(VIZ + json.dumps({"line": number, "keys": keyspace(client)}), flush=True)


main()
'''


def run_commands(code: str) -> dict[str, Any]:
    """Run the commands in `code` and return the usual run result (stdout holds the redis-cli style transcript)."""
    return run_python(RUNNER, code)


def _short(s: str) -> str:
    return s if len(s) <= 80 else s[:79] + "…"


def trace_commands(code: str) -> dict[str, Any]:
    """The step-through visualizer for Redis: one step per command, with its reply and every key's value after it."""
    marker = "\x1e" + secrets.token_hex(12) + "\x1f"
    run = run_python(RUNNER.replace("\nVIZ = None ", f"\nVIZ = {marker!r} ", 1), code)
    transcript = ""
    steps: list[dict[str, Any]] = []
    numbers: dict[str, int] = {}
    for line in run["stdout"].split("\n"):        # not splitlines(): it also splits at the marker's \x1e
        if not line.startswith(marker):
            transcript += line + "\n" if line else ""
            continue
        try:
            data = json.loads(line[len(marker):])
        except ValueError:
            continue
        heap: dict[str, Any] = {}
        variables: list[list[Any]] = []
        for k in data.get("keys", []):
            name = k["key"] + (f"  ⏱ {round(k['ttl'] / 1000)}s" if isinstance(k.get("ttl"), int) and k["ttl"] > 0 else "")
            kind, value = k.get("type"), k.get("value")
            if kind == "string":
                variables.append([name, {"p": _short(json.dumps(value)), "s": 1}])
                continue
            oid = numbers.setdefault(k["key"], len(numbers) + 1)
            more = max(0, (k.get("size") or 0) - len(value or []))
            if kind in ("list", "set"):
                heap[str(oid)] = {"type": kind, "items": [{"p": _short(json.dumps(v)), "s": 1} for v in value], "more": more}
            elif kind == "hash":
                heap[str(oid)] = {"type": "hash", "obj": 1, "more": more,
                                  "pairs": [[{"p": f, "s": 0}, {"p": _short(json.dumps(v)), "s": 1}] for f, v in value]}
            elif kind == "zset":
                heap[str(oid)] = {"type": "sorted set", "more": more,
                                  "pairs": [[{"p": _short(json.dumps(m)), "s": 1}, {"p": format(sc, "g")}] for m, sc in value]}
            else:
                heap[str(oid)] = {"type": kind or "?", "text": f"a {kind}"}
            variables.append([name, {"r": oid}])
        steps.append({"event": "line", "line": data.get("line", 0), "file": "commands.redis", "heap": heap, "out": len(transcript),
                      "frames": [{"name": "Keys", "plain": 1, "line": data.get("line", 0), "vars": variables,
                                  "note": "No keys yet — SET, LPUSH, HSET or SADD make one."}]})
    error = None if run.get("exit_code") == 0 else (run.get("stderr") or "").strip().splitlines()[-1:] or ["The commands didn't finish."]
    return {"steps": steps[:400], "stdout": transcript[-20000:], "error": error if error is None else error[0][:500],
            "stopped": None, "entry": "commands.redis"}
