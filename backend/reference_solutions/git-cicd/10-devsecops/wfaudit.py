"""wfaudit.py — audit a GitHub Actions workflow for common security problems (reference solution)."""

from __future__ import annotations

# The rules live here; the building blocks they use are in checks.py.
import yaml
from checks import CURL_PIPE_RE, PR_HEAD_RE, SECRET_RE, UNTRUSTED_RE, expressions, is_unpinned, triggers


def audit(yaml_text: str) -> list[dict]:
    wf = yaml.safe_load(yaml_text) or {}
    findings: list[dict] = []

    def add(rule: str, job: str | None = None, step: int | None = None) -> None:
        findings.append({"rule": rule, "job": job, "step": step})

    perms = wf.get("permissions")
    if perms is None or perms == "write-all":
        add("broad-permissions")
    privileged = "pull_request_target" in triggers(wf)

    for job_id, job in (wf.get("jobs") or {}).items():
        job = job or {}
        if job.get("permissions") == "write-all":
            add("broad-permissions", job_id)
        if isinstance(job.get("uses"), str) and is_unpinned(job["uses"]):
            add("unpinned-action", job_id)
        for i, step in enumerate(job.get("steps") or []):
            step = step or {}
            uses = step.get("uses")
            if isinstance(uses, str):
                if is_unpinned(uses):
                    add("unpinned-action", job_id, i)
                ref = str((step.get("with") or {}).get("ref", ""))
                if privileged and uses.startswith("actions/checkout@") and PR_HEAD_RE.search(ref):
                    add("pwn-request", job_id, i)
            run = step.get("run")
            if isinstance(run, str):
                exprs = expressions(run)
                if any(UNTRUSTED_RE.search(e) for e in exprs):
                    add("script-injection", job_id, i)
                if any(SECRET_RE.search(e) for e in exprs):
                    add("secret-in-run", job_id, i)
                if CURL_PIPE_RE.search(run):
                    add("curl-pipe-shell", job_id, i)

    return sorted(findings, key=lambda f: (f["job"] or "", -1 if f["step"] is None else f["step"], f["rule"]))
