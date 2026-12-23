"""Watch Celery tasks and queues."""

import time

from celery import signals

_started, _tasks = {}, {}
_COUNTER = {"SUCCESS": "done", "FAILURE": "failed", "RETRY": "retried"}


def _begin(task_id, **_):
    _started[task_id] = time.perf_counter()


def _end(task_id, task, state=None, **_):
    seconds = time.perf_counter() - _started.pop(task_id, time.perf_counter())
    row = _tasks.setdefault(task.name, {"done": 0, "failed": 0, "retried": 0, "slowest": 0.0})
    if state in _COUNTER:
        row[_COUNTER[state]] += 1
    row["slowest"] = max(row["slowest"], seconds)


def install():
    """Connect the signal handlers. Safe to call twice."""
    signals.task_prerun.connect(_begin)
    signals.task_postrun.connect(_end)


def report():
    """Task name -> done, failed, retried, slowest."""
    return {name: dict(row) for name, row in _tasks.items()}


def queue_lengths(app, names):
    """Queue name -> waiting messages."""
    lengths = {}
    for name in names:
        with app.connection_for_read() as connection:
            try:
                lengths[name] = connection.default_channel.queue_declare(name, passive=True).message_count
            except connection.channel_errors:
                lengths[name] = 0
    return lengths


def problems(report, waiting, limits):
    """Warnings about queues and tasks, as texts."""
    found = [f"queue {name}: {count} waiting" for name, count in sorted(waiting.items()) if count > limits["waiting"]]
    for name, row in sorted(report.items()):
        finished = row["done"] + row["failed"]
        if finished and finished >= limits["least"] and row["failed"] / finished > limits["failed"]:
            found.append(f"task {name}: {row['failed'] / finished:.0%} failed")
    return found


def settings(env):
    """Celery settings from environment variables."""
    if not env.get("BROKER_URL"):
        raise ValueError("BROKER_URL is not set")
    return {
        "broker_url": env["BROKER_URL"],
        "result_backend": env.get("RESULT_BACKEND"),
        "worker_concurrency": int(env.get("CONCURRENCY", "4")),
        "task_always_eager": env.get("EAGER", "").lower() in ("1", "true", "yes"),
    }


if __name__ == "__main__":
    import jobs
    from kit import run_worker

    install()
    run_worker(jobs.app)
    for job in (jobs.fine.delay(0.2), jobs.broken.delay(), jobs.shaky.delay()):
        job.get(timeout=10, propagate=False)
    time.sleep(0.3)
    print(report())
