"""Collect monthly payments through an unreliable bank."""

from celery import Celery, Task

import bank

app = Celery("pay", broker="memory://", backend="cache+memory://")

BASE = 2        # seconds before the first retry
CAP = 60        # longest pause

_failed = []


def backoff(retry, base, cap):
    """Seconds to wait before the next attempt."""
    return min(cap, base * 2**retry)


class RecordedTask(Task):
    def on_failure(self, exc, task_id, args, kwargs, einfo):
        _failed.append({"task": self.name, "args": list(args), "error": str(exc)})


@app.task(bind=True, base=RecordedTask, name="pay.collect", max_retries=4)
def collect(self, customer, cents):
    try:
        return {"status": "paid", "receipt": bank.charge(customer, cents)}
    except bank.Declined:
        return {"status": "declined", "receipt": None}
    except bank.Busy as error:
        raise self.retry(exc=error, countdown=error.retry_after)
    except bank.Unavailable as error:
        raise self.retry(exc=error, countdown=backoff(self.request.retries, BASE, CAP))


def failed_jobs():
    """The jobs that failed for good, oldest first."""
    return list(_failed)


def repeat_failed():
    """Send the failed jobs again and return how many there were."""
    jobs = list(_failed)
    _failed.clear()
    for job in jobs:
        app.send_task(job["task"], args=job["args"])
    return len(jobs)


if __name__ == "__main__":
    from kit import run_worker

    bank.plan(bank.Unavailable(), bank.Unavailable())
    run_worker(app)
    print(collect.delay("asha", 49900).get(timeout=20))
