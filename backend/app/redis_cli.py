"""The Redis Playground: run Redis commands, one per line, and print the replies like redis-cli.

The commands run in the same sandbox as the Python Playground, against fakeredis (Redis in memory), on one connection
so MULTI/EXEC and WATCH work. Every run starts from an empty server. The runner below is ours; the learner's commands
reach it only as stdin, so it never executes them as Python.
"""

from __future__ import annotations

from typing import Any

from .grader.service import run_python

RUNNER = r'''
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


main()
'''


def run_commands(code: str) -> dict[str, Any]:
    """Run the commands in `code` and return the usual run result (stdout holds the redis-cli style transcript)."""
    return run_python(RUNNER, code)
