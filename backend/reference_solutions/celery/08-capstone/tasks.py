"""The worker side of the export service."""

import csv
import io
from datetime import datetime, timedelta, timezone

from celery import Celery, Task

import source
import store

app = Celery("exports", broker="memory://", backend="cache+memory://")

PAUSE = 5        # seconds before a retry
FINAL = ("done", "failed", "cancelled")


class ExportTask(Task):
    def on_failure(self, exc, task_id, args, kwargs, einfo):
        export_id = args[0] if args else kwargs["export_id"]
        store.change(export_id, ["queued", "running"], status="failed", error=str(exc))


@app.task(bind=True, base=ExportTask, name="export.run", max_retries=3)
def run(self, export_id):
    """Write the CSV page by page."""
    export = store.get(export_id)
    if export is None:
        return
    total = source.page_count(export["customer"], export["month"])
    if not store.change(export_id, ["queued", "running"], status="running", done=0, total=total):
        return
    text = io.StringIO(newline="")
    writer = csv.writer(text)
    writer.writerow(["date", "product", "cents"])
    for page in range(total):
        try:
            writer.writerows(source.fetch(export["customer"], export["month"], page))
        except source.Unavailable as error:
            raise self.retry(exc=error, countdown=PAUSE)
        if not store.change(export_id, ["running"], done=page + 1):
            return
    store.change(export_id, ["running"], status="done", file=text.getvalue())


@app.task(name="export.clean_up")
def clean_up(days=7):
    """Delete old exports that are finished."""
    limit = datetime.now(timezone.utc) - timedelta(days=days)
    old = [export["id"] for export in store.everything() if export["status"] in FINAL and export["created"] < limit]
    for export_id in old:
        store.delete(export_id)
    return len(old)
