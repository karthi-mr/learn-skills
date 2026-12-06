"""Background reports and job status."""

import uuid
from collections import Counter

from deps import Products
from fastapi import APIRouter, BackgroundTasks, HTTPException, Request

router = APIRouter()


def build_report(jobs: dict, job_id: str, items: list[dict]):
    jobs[job_id]["status"] = "running"
    jobs[job_id].update(status="done", result={"total_products": len(items), "by_category": dict(Counter(x["category"] for x in items))})


@router.post("/reports", status_code=202)
def create_report(request: Request, background: BackgroundTasks, p: Products):
    job_id = uuid.uuid4().hex
    jobs = request.app.state.jobs
    jobs[job_id] = {"job_id": job_id, "status": "pending", "result": None}
    background.add_task(build_report, jobs, job_id, list(p.values()))
    return {"job_id": job_id}


@router.get("/jobs/{job_id}")
def job_status(job_id: str, request: Request):
    job = request.app.state.jobs.get(job_id)
    if not job:
        raise HTTPException(404, "Unknown job")
    return job
