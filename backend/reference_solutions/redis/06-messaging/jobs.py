"""Reliable job queue on Redis Streams — see the brief for the exact keys and rules."""
import json

from redis.exceptions import ResponseError

from conn import get_client

r = get_client()
GROUP = "workers"
MAX_DELIVERIES = 3
RESULT_TTL = 3600


def _stream(queue: str) -> str:
    return f"jobs:{queue}"


def _job(entry_id: str, fields: dict) -> dict:
    return {"id": entry_id, "kind": fields["kind"], "payload": json.loads(fields["payload"])}


def enqueue(queue: str, kind: str, payload: dict) -> str:
    if not isinstance(kind, str) or not kind:
        raise ValueError("kind must be a non-empty string")
    return r.xadd(_stream(queue), {"kind": kind, "payload": json.dumps(payload)})


def ensure_group(queue: str) -> bool:
    try:
        r.xgroup_create(_stream(queue), GROUP, id="0", mkstream=True)
        return True
    except ResponseError as exc:
        if "BUSYGROUP" in str(exc):
            return False
        raise


def claim_next(queue: str, consumer: str, count: int = 1) -> list[dict]:
    ensure_group(queue)
    reply = r.xreadgroup(GROUP, consumer, {_stream(queue): ">"}, count=count)
    return [_job(entry_id, fields) for _, entries in reply for entry_id, fields in entries]


def ack(queue: str, job_id: str) -> bool:
    return r.xack(_stream(queue), GROUP, job_id) == 1


def _publish(queue: str, job_id: str, status: str) -> None:
    r.publish(f"jobs:{queue}:events", json.dumps({"id": job_id, "status": status}))


def process(queue: str, consumer: str, handlers: dict, count: int = 10) -> dict:
    done = failed = 0
    for job in claim_next(queue, consumer, count):
        handler = handlers.get(job["kind"])
        try:
            if handler is None:
                raise LookupError(f"no handler for {job['kind']}")
            value = handler(job["payload"])
        except Exception as exc:          # one bad job must not stop the batch
            message = str(exc) if handler is not None else f"no handler for {job['kind']}"
            r.set(f"job:{job['id']}:error", message, ex=RESULT_TTL)
            _publish(queue, job["id"], "failed")
            failed += 1
            continue
        r.set(f"job:{job['id']}:result", json.dumps(value), ex=RESULT_TTL)
        ack(queue, job["id"])
        _publish(queue, job["id"], "done")
        done += 1
    return {"done": done, "failed": failed}


def result(job_id: str):
    raw = r.get(f"job:{job_id}:result")
    return None if raw is None else json.loads(raw)


def retry_stale(queue: str, consumer: str, min_idle_ms: int) -> list[dict]:
    stream = _stream(queue)
    try:
        pending = r.xpending_range(stream, GROUP, "-", "+", 100)
    except ResponseError:
        return []
    claimed = []
    for p in pending:
        if p["time_since_delivered"] < min_idle_ms:
            continue
        entry_id = p["message_id"]
        if p["times_delivered"] >= MAX_DELIVERIES:
            entries = r.xrange(stream, entry_id, entry_id)
            fields = entries[0][1] if entries else {}
            r.xadd(f"{stream}:dead", {**fields, "original_id": entry_id, "deliveries": str(p["times_delivered"])})
            r.xack(stream, GROUP, entry_id)
            continue
        for got_id, fields in r.xclaim(stream, GROUP, consumer, min_idle_ms, [entry_id]):
            claimed.append(_job(got_id, fields))
    return claimed


def stats(queue: str) -> dict:
    stream = _stream(queue)
    try:
        pending = r.xpending(stream, GROUP)["pending"]
    except ResponseError:
        pending = 0
    return {"length": r.xlen(stream), "pending": pending, "dead": r.xlen(f"{stream}:dead")}
