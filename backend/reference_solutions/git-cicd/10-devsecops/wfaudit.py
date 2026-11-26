"""wfaudit.py — audit a GitHub Actions workflow for common security problems (reference solution)."""

from __future__ import annotations

import re

import yaml

SHA_RE = re.compile(r"^[0-9a-f]{40}$")
EXPR_RE = re.compile(r"\$\{\{(.*?)\}\}", re.S)
UNTRUSTED_RE = re.compile(
    r"github\.head_ref\b"
    r"|github\.event\.(issue|pull_request|comment|review|review_comment|discussion)\.(title|body)\b"
    r"|github\.event\.pull_request\.head\.(ref|label)\b"
    r"|github\.event\.head_commit\.message\b"
    r"|github\.event\.commits\b.*\bmessage\b"
)
SECRET_RE = re.compile(r"\bsecrets\.")
CURL_PIPE_RE = re.compile(r"\b(curl|wget)\b[^\n|]*\|\s*(sudo\s+)?(ba)?sh\b")
PR_HEAD_RE = re.compile(r"github\.event\.pull_request\.head|github\.head_ref")


def _triggers(wf: dict) -> set[str]:
    on = wf.get("on", wf.get(True))
    if isinstance(on, str):
        return {on}
    if isinstance(on, (list, dict)):
        return set(on)
    return set()


def _unpinned(uses: str) -> bool:
    if uses.startswith(("./", "docker://")) or "@" not in uses:
        return False
    return not SHA_RE.match(uses.rsplit("@", 1)[1])


def _expressions(text: str) -> list[str]:
    return EXPR_RE.findall(text)


def audit(yaml_text: str) -> list[dict]:
    wf = yaml.safe_load(yaml_text) or {}
    findings: list[dict] = []

    def add(rule: str, job: str | None = None, step: int | None = None) -> None:
        findings.append({"rule": rule, "job": job, "step": step})

    perms = wf.get("permissions")
    if perms is None or perms == "write-all":
        add("broad-permissions")
    privileged = "pull_request_target" in _triggers(wf)

    for job_id, job in (wf.get("jobs") or {}).items():
        job = job or {}
        if job.get("permissions") == "write-all":
            add("broad-permissions", job_id)
        if isinstance(job.get("uses"), str) and _unpinned(job["uses"]):
            add("unpinned-action", job_id)
        for i, step in enumerate(job.get("steps") or []):
            step = step or {}
            uses = step.get("uses")
            if isinstance(uses, str):
                if _unpinned(uses):
                    add("unpinned-action", job_id, i)
                ref = str((step.get("with") or {}).get("ref", ""))
                if privileged and uses.startswith("actions/checkout@") and PR_HEAD_RE.search(ref):
                    add("pwn-request", job_id, i)
            run = step.get("run")
            if isinstance(run, str):
                exprs = _expressions(run)
                if any(UNTRUSTED_RE.search(e) for e in exprs):
                    add("script-injection", job_id, i)
                if any(SECRET_RE.search(e) for e in exprs):
                    add("secret-in-run", job_id, i)
                if CURL_PIPE_RE.search(run):
                    add("curl-pipe-shell", job_id, i)

    return sorted(findings, key=lambda f: (f["job"] or "", -1 if f["step"] is None else f["step"], f["rule"]))
