"""Sandbox runner — executed in a *separate* Python process by the grader.

    python -I runner.py <workdir> <spec.json> <out.json>

It imports the learner's FastAPI application, drives it with Starlette's
TestClient and writes a JSON report to <out.json>. Keeping this in its own
process means a broken / malicious / infinite-looping submission can never
take the platform down: the parent simply kills it on timeout.

This file intentionally imports nothing from the platform package.
"""

from __future__ import annotations

import contextlib
import importlib
import io
import json
import os
import random
import string
import sys
import time
import traceback
from typing import Any

MAX_BODY_PREVIEW = 600


def _sub(value: Any, variables: dict[str, Any]) -> Any:
    """Replace {{var}} placeholders recursively."""
    if isinstance(value, str):
        for key, val in variables.items():
            token = "{{" + key + "}}"
            if value == token:
                return val  # keep the original type (e.g. int ids)
            value = value.replace(token, str(val))
        return value
    if isinstance(value, dict):
        return {k: _sub(v, variables) for k, v in value.items()}
    if isinstance(value, list):
        return [_sub(v, variables) for v in value]
    return value


def _get_path(data: Any, dotted: str) -> Any:
    cur = data
    if dotted in ("", "."):
        return cur
    for part in dotted.split("."):
        if isinstance(cur, list):
            cur = cur[int(part)]
        elif isinstance(cur, dict):
            cur = cur[part]
        else:
            raise KeyError(dotted)
    return cur


def _subset(expected: Any, actual: Any) -> bool:
    if isinstance(expected, dict):
        return isinstance(actual, dict) and all(k in actual and _subset(v, actual[k]) for k, v in expected.items())
    if isinstance(expected, float) and isinstance(actual, (int, float)):
        return abs(expected - actual) < 1e-6
    return expected == actual


def _preview(resp) -> str:
    text = resp.text
    return text if len(text) <= MAX_BODY_PREVIEW else text[:MAX_BODY_PREVIEW] + "…"


def _check(step: dict, resp, label: str) -> str | None:
    """Return an error message, or None when every expectation holds."""
    exp = step.get("expect", {})
    if "status" in exp:
        allowed = exp["status"] if isinstance(exp["status"], list) else [exp["status"]]
        if resp.status_code not in allowed:
            return f"{label} → expected status {' or '.join(map(str, allowed))}, got {resp.status_code}. Body: {_preview(resp)}"

    needs_json = any(k in exp for k in ("json", "keys", "not_keys", "type", "len", "min_len", "paths", "each_keys"))
    body: Any = None
    if needs_json:
        try:
            body = resp.json()
        except Exception:  # noqa: BLE001
            return f"{label} → response is not valid JSON. Body: {_preview(resp)}"

    if "type" in exp:
        want = {"list": list, "dict": dict, "object": dict, "array": list}[exp["type"]]
        if not isinstance(body, want):
            return f"{label} → expected a JSON {exp['type']}, got {type(body).__name__}. Body: {_preview(resp)}"
    if "json" in exp and not _subset(exp["json"], body):
        return f"{label} → JSON did not contain {json.dumps(exp['json'])}. Body: {_preview(resp)}"
    if "keys" in exp:
        if not isinstance(body, dict):
            return f"{label} → expected a JSON object with keys {exp['keys']}. Body: {_preview(resp)}"
        missing = [k for k in exp["keys"] if k not in body]
        if missing:
            return f"{label} → missing keys {missing}. Body: {_preview(resp)}"
    if "each_keys" in exp:
        if not isinstance(body, list):
            return f"{label} → expected a JSON list. Body: {_preview(resp)}"
        for item in body:
            missing = [k for k in exp["each_keys"] if not isinstance(item, dict) or k not in item]
            if missing:
                return f"{label} → list item missing keys {missing}. Body: {_preview(resp)}"
    if "not_keys" in exp:
        def _walk(obj):
            if isinstance(obj, dict):
                for k, v in obj.items():
                    yield k
                    yield from _walk(v)
            elif isinstance(obj, list):
                for v in obj:
                    yield from _walk(v)
        leaked = sorted(set(exp["not_keys"]) & set(_walk(body)))
        if leaked:
            return f"{label} → response must NOT expose {leaked}. Body: {_preview(resp)}"
    if "len" in exp and (not hasattr(body, "__len__") or len(body) != exp["len"]):
        return f"{label} → expected length {exp['len']}, got {len(body) if hasattr(body, '__len__') else 'n/a'}. Body: {_preview(resp)}"
    if "min_len" in exp and (not hasattr(body, "__len__") or len(body) < exp["min_len"]):
        return f"{label} → expected at least {exp['min_len']} items. Body: {_preview(resp)}"
    for dotted, want in exp.get("paths", {}).items():
        try:
            got = _get_path(body, dotted)
        except (KeyError, IndexError, ValueError, TypeError):
            return f"{label} → JSON path '{dotted}' not found. Body: {_preview(resp)}"
        if not _subset(want, got):
            return f"{label} → JSON path '{dotted}' expected {json.dumps(want)}, got {json.dumps(got, default=str)}"
    for header in exp.get("headers", []):
        if header.lower() not in {h.lower() for h in resp.headers.keys()}:
            return f"{label} → expected response header '{header}'. Headers: {dict(resp.headers)}"
    for header, want in exp.get("header_equals", {}).items():
        got = resp.headers.get(header)
        if got is None or str(want).lower() not in got.lower():
            return f"{label} → header '{header}' expected to contain '{want}', got '{got}'"
    if "contains" in exp and str(exp["contains"]) not in resp.text:
        return f"{label} → body should contain '{exp['contains']}'. Body: {_preview(resp)}"
    return None


class StepTimeout(Exception):
    pass


@contextlib.contextmanager
def _deadline(seconds: float):
    """Abort a single step that hangs (e.g. a WebSocket that never replies)."""
    import signal

    if not hasattr(signal, "setitimer"):
        yield
        return

    def _raise(signum, frame):
        raise StepTimeout(f"step took longer than {seconds:.0f}s")

    old = signal.signal(signal.SIGALRM, _raise)
    signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, old)


def _run_websocket(client, step: dict, variables: dict) -> tuple[str | None, Any]:
    """Execute a WebSocket conversation. Returns (error, last_json_received)."""
    path = step["websocket"]
    label = f"WS {path}"
    last_json: Any = None
    try:
        with client.websocket_connect(path, **({"headers": step["headers"]} if step.get("headers") else {})) as ws:
            if step.get("expect_reject"):
                try:
                    ws.receive_text()
                except Exception:  # noqa: BLE001 - rejected as expected
                    return None, None
                return f"{label} → connection should have been rejected", None
            for msg in step.get("messages", []):
                if "send_text" in msg:
                    ws.send_text(str(msg["send_text"]))
                elif "send_json" in msg:
                    ws.send_json(msg["send_json"])
                elif "receive_text" in msg:
                    got = ws.receive_text()
                    if got != str(msg["receive_text"]):
                        return f"{label} → expected text {msg['receive_text']!r}, received {got!r}", last_json
                elif "receive_contains" in msg:
                    got = ws.receive_text()
                    if str(msg["receive_contains"]) not in got:
                        return f"{label} → expected a message containing {msg['receive_contains']!r}, received {got!r}", last_json
                elif "receive_json" in msg:
                    got = ws.receive_json()
                    last_json = got
                    if not _subset(msg["receive_json"], got):
                        return f"{label} → expected JSON containing {json.dumps(msg['receive_json'])}, received {json.dumps(got, default=str)}", last_json
    except StepTimeout:
        raise
    except Exception as exc:  # noqa: BLE001
        if step.get("expect_reject"):
            return None, None
        return f"{label} → WebSocket error: {exc!r}", last_json
    return None, last_json


def _serialise(resp) -> dict:
    try:
        body: Any = resp.json()
        kind = "json"
    except Exception:  # noqa: BLE001
        body, kind = resp.text[:4000], "text"
    return {"status": resp.status_code, "headers": dict(resp.headers), "body": body, "kind": kind}


def main() -> None:
    workdir, spec_path, out_path = sys.argv[1], sys.argv[2], sys.argv[3]
    with open(spec_path, encoding="utf-8") as fh:
        spec = json.load(fh)
    os.chdir(workdir)
    sys.path.insert(0, workdir)

    report: dict[str, Any] = {"import_error": None, "checks": {}, "stdout": ""}
    captured = io.StringIO()

    def write() -> None:
        report["stdout"] = captured.getvalue()[-4000:]
        with open(out_path, "w", encoding="utf-8") as fh:
            json.dump(report, fh, default=str)

    try:
        with contextlib.redirect_stdout(captured), contextlib.redirect_stderr(captured):
            module = importlib.import_module(spec.get("module", "main"))
        app = getattr(module, spec.get("app_attr", "app"), None)
        if app is None:
            raise AttributeError(f"No variable named `{spec.get('app_attr', 'app')}` found in {spec.get('module', 'main')}.py")
    except BaseException:  # noqa: BLE001 - SystemExit etc. must be reported too
        report["import_error"] = "".join(traceback.format_exc(limit=6).splitlines(True)[-12:])
        write()
        return

    from fastapi.testclient import TestClient

    rand = "".join(random.choices(string.ascii_lowercase + string.digits, k=6))
    variables: dict[str, Any] = {"rand": rand}

    try:
        with contextlib.redirect_stdout(captured), contextlib.redirect_stderr(captured):
            with TestClient(app, raise_server_exceptions=False) as client:
                for check in spec.get("checks", []):
                    cid = check["id"]
                    result: dict[str, Any] = {"passed": True, "message": None, "responses": []}
                    for step in check.get("steps", []):
                        step = _sub(step, variables)
                        if "websocket" in step:
                            try:
                                with _deadline(10):
                                    error, last = _run_websocket(client, step, variables)
                            except StepTimeout:
                                error, last = f"WS {step['websocket']} → no reply within 10s (did you forget to send a message?)", None
                            if error:
                                result.update(passed=False, message=error)
                                break
                            for var, dotted in step.get("save", {}).items():
                                try:
                                    variables[var] = _get_path(last, dotted)
                                except Exception:  # noqa: BLE001
                                    result.update(passed=False, message=f"WS {step['websocket']} → could not read '{dotted}' from the last message")
                                    break
                            if not result["passed"]:
                                break
                            continue
                        method = step.get("method", "GET").upper()
                        path = step["path"]
                        label = f"{method} {path}"
                        kwargs: dict[str, Any] = {"headers": step.get("headers")}
                        if "follow_redirects" in step:          # e.g. false to assert a 301/302 + Location
                            kwargs["follow_redirects"] = bool(step["follow_redirects"])
                        if "json" in step:
                            body = step["json"]
                            for key, times in step.get("expand", {}).items():
                                body = {**body, key: list(body[key]) * int(times)}
                            kwargs["json"] = body
                        if "data" in step:
                            kwargs["data"] = step["data"]
                        if "files" in step:
                            kwargs["files"] = {
                                name: (f.get("filename", "file.txt"), (f.get("content", "") * int(f.get("repeat", 1))).encode(), f.get("content_type", "text/plain"))
                                for name, f in step["files"].items()
                            }
                        if "params" in step:
                            kwargs["params"] = step["params"]
                        repeat = int(step.get("repeat", 1))
                        try:
                            with _deadline(15):
                                for _ in range(repeat):
                                    started = time.perf_counter()
                                    resp = client.request(method, path, **kwargs)
                                    elapsed = time.perf_counter() - started
                        except StepTimeout:
                            result.update(passed=False, message=f"{label} → no response within 15s")
                            break
                        except Exception as exc:  # noqa: BLE001
                            result.update(passed=False, message=f"{label} → request crashed: {exc!r}")
                            break
                        result["responses"].append(_serialise(resp))
                        error = _check(step, resp, label)
                        max_s = step.get("expect", {}).get("max_seconds")
                        if not error and max_s is not None and elapsed > float(max_s):
                            error = f"{label} → took {elapsed:.2f}s, must finish within {max_s}s (are the calls running concurrently?)"
                        if error:
                            result.update(passed=False, message=error)
                            break
                        for var, dotted in step.get("save", {}).items():
                            try:
                                variables[var] = _get_path(resp.json(), dotted)
                            except Exception:  # noqa: BLE001
                                result.update(passed=False, message=f"{label} → could not read '{dotted}' from the response. Body: {_preview(resp)}")
                                break
                        if not result["passed"]:
                            break
                    report["checks"][cid] = result
    except BaseException:  # noqa: BLE001 - e.g. lifespan startup crashed
        report["import_error"] = "Application crashed while starting or running:\n" + "".join(
            traceback.format_exc(limit=6).splitlines(True)[-12:]
        )
    write()


if __name__ == "__main__":
    main()
