"""The web side of the export service."""

from fastapi import FastAPI, HTTPException, Response
from pydantic import BaseModel, Field

import store
from tasks import run

api = FastAPI()


class NewExport(BaseModel):
    customer: str = Field(min_length=1)
    month: str = Field(pattern=r"^\d{4}-(0[1-9]|1[0-2])$")


def find(export_id):
    export = store.get(export_id)
    if export is None:
        raise HTTPException(404, "no such export")
    return export


@api.post("/exports", status_code=202)
def start(wanted: NewExport, response: Response):
    export = store.latest(wanted.customer, wanted.month)
    if export and export["status"] in ("queued", "running", "done"):
        response.status_code = 200
    else:
        export = store.create(wanted.customer, wanted.month)
        run.delay(export["id"])
    return {"id": export["id"], "status_url": f"/exports/{export['id']}"}


@api.get("/exports/{export_id}")
def status(export_id: int):
    export = find(export_id)
    return {key: export[key] for key in ("id", "status", "done", "total", "error")}


@api.get("/exports/{export_id}/file")
def download(export_id: int):
    export = find(export_id)
    if export["status"] != "done":
        raise HTTPException(409, f"the export is {export['status']}")
    return Response(export["file"], media_type="text/csv")


@api.delete("/exports/{export_id}")
def cancel(export_id: int):
    find(export_id)
    if not store.change(export_id, ["queued", "running"], status="cancelled"):
        raise HTTPException(409, "the export is finished")
    return status(export_id)


if __name__ == "__main__":
    import time

    from kit import call, run_worker
    from tasks import app

    print(call("POST", "/exports", {"customer": "acme", "month": "2026-01"}))
    run_worker(app)
    time.sleep(2)
    print(call("GET", "/exports/1"))
    print(call("GET", "/exports/1/file"))
