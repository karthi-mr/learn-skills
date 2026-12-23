"""Three tasks to watch. Leave this file as it is."""

import time

from celery import Celery

app = Celery("jobs", broker="memory://", backend="cache+memory://")


@app.task(name="jobs.fine")
def fine(seconds):
    time.sleep(seconds)


@app.task(name="jobs.broken")
def broken():
    raise RuntimeError("broken")


@app.task(name="jobs.shaky", bind=True)
def shaky(self):
    if self.request.retries == 0:
        raise self.retry(countdown=0.05)
