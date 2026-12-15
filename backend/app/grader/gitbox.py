"""Playground → Git: a throwaway repository you drive with real git commands, plus the data for a history diagram.

Each command runs in a fresh sandbox (like every other playground run), so the repository travels with the request:
the browser keeps it as a gzipped tar (base64) and sends it back with the next command. Unpacking and packing happen
inside the sandbox as the sandbox user; the server only reads the packed result through a random file name, without
following links, so a learner can't trick it into reading files the sandbox itself can't.

After the command, a small script reports the commit graph (all refs, parents, messages), HEAD, the status and the
working-tree files (small text files with their contents) for the diagram and the file panel.
"""

from __future__ import annotations

import base64
import binascii
import os
import secrets
import stat
import subprocess
import time
from pathlib import Path, PurePosixPath
from typing import Any

from .service import _cleanup, _new_tmp, _run, _sandbox_env

TIMEOUT = 10
MAX_STATE_BYTES = 2 * 1024 * 1024        # the packed repository, both ways
MAX_COMMITS = 80
MAX_FILES = 60
MAX_FILE_BYTES = 20_000
SEP = "\x1f"

# ------------------------------------------------------------------------------------------- scenarios
_PRELUDE = r"""
set -e
n=0
commit() {   # commit "Author" "message" — fixed, increasing dates so the history reads like a real project
  n=$((n+1))
  d=$(printf '2025-03-%02dT%02d:%02d:00+05:30' $((n/4+3)) $((9+n%9)) $((n*7%60)))
  GIT_AUTHOR_NAME="$1" GIT_AUTHOR_EMAIL="$(echo "$1" | tr 'A-Z' 'a-z')@example.com" \
  GIT_COMMITTER_NAME="$1" GIT_COMMITTER_EMAIL="$(echo "$1" | tr 'A-Z' 'a-z')@example.com" \
  GIT_AUTHOR_DATE="$d" GIT_COMMITTER_DATE="$d" git commit -q -m "$2"
}
git init -q -b main
"""

SCENARIOS: dict[str, dict[str, Any]] = {
    "basics": {
        "title": "Your first commits",
        "summary": "A small project with two commits. Change a file, stage it and commit it.",
        "steps": [
            "See where you are: `git status` and `git log --oneline`",
            "Change a file — open **app.py** in the Files panel and edit it, or run `echo 'print(\"bye\")' >> app.py`",
            "See the change: `git diff`",
            "Stage and commit it: `git add app.py` then `git commit -m \"Say bye\"`",
            "Look at the history again: `git log --oneline` — and at the diagram",
        ],
        "setup": r"""
printf '# Greeter\n\nA tiny app for the Git playground.\n' > README.md
git add README.md
commit Asha "Add README"
printf 'print("hello")\n' > app.py
git add app.py
commit Asha "Add app.py"
""",
    },
    "empty": {
        "title": "Start from scratch",
        "summary": "An empty repository on branch main — no commits yet.",
        "steps": [
            "Create a file: `echo '# My project' > README.md`",
            "Stage and commit: `git add README.md` then `git commit -m \"First commit\"`",
            "Make a branch and switch to it: `git switch -c feature`",
            "Commit something there, then `git switch main` and `git merge feature`",
        ],
        "setup": "",
    },
    "merge": {
        "title": "Branch and merge",
        "summary": "A login feature was built on its own branch while main moved on. Bring it into main.",
        "steps": [
            "See all branches: `git branch` and `git log --oneline --graph --all`",
            "You are on main. Merge the feature: `git merge feature/login`",
            "The diagram now shows a merge commit with two parents",
            "Tidy up: `git branch -d feature/login`",
            "Try a fast-forward too: `git switch -c hotfix`, commit, `git switch main`, `git merge hotfix`",
        ],
        "setup": r"""
printf '# Shop\n' > README.md
printf 'def home():\n    return "Welcome"\n' > app.py
git add .
commit Asha "Initial commit"
printf 'def home():\n    return "Welcome to the shop"\n' > app.py
git add app.py
commit Asha "Friendlier home page"
git switch -q -c feature/login
printf 'def login(user, password):\n    return user == "admin" and password == "secret"\n' > login.py
git add login.py
commit Ben "Add login function"
printf 'def logout(user):\n    return f"bye {user}"\n' >> login.py
git add login.py
commit Ben "Add logout"
git switch -q main
printf '# Shop\n\nRun with `python app.py`.\n' > README.md
git add README.md
commit Chloe "Document how to run"
""",
    },
    "conflict": {
        "title": "Fix a merge conflict",
        "summary": "main and feature/fast both changed the same line of config.ini. Merge and resolve it.",
        "steps": [
            "Merge: `git merge feature/fast` — git stops with a CONFLICT",
            "`git status` lists config.ini as “both modified”",
            "Open **config.ini** in the Files panel: keep the value you want and delete the `<<<<<<<`, `=======` and `>>>>>>>` lines",
            "Mark it resolved and finish: `git add config.ini` then `git commit -m \"Merge feature/fast\"`",
            "Changed your mind mid-way? `git merge --abort` puts everything back",
        ],
        "setup": r"""
printf '[server]\nport = 8080\ntimeout = 30\nworkers = 2\n' > config.ini
git add config.ini
commit Asha "Add config"
git switch -q -c feature/fast
sed -i 's/timeout = 30/timeout = 10/' config.ini
git add config.ini
commit Ben "Lower timeout for faster failures"
git switch -q main
sed -i 's/timeout = 30/timeout = 60/' config.ini
git add config.ini
commit Chloe "Raise timeout for slow clients"
""",
    },
    "rebase": {
        "title": "Rebase a branch",
        "summary": "feature/search started a while ago; main has moved. Replay it on top of main for a straight history.",
        "steps": [
            "You are on feature/search. Look at the diagram: it branches off an older commit",
            "Replay your commits on top of main: `git rebase main`",
            "The feature commits get new hashes and now sit after main's commits",
            "Bring main up to date without a merge commit: `git switch main` then `git merge --ff-only feature/search`",
            "Compare: `git log --oneline --graph --all`",
        ],
        "setup": r"""
printf 'items = ["kettle", "lamp", "rug"]\n' > store.py
git add store.py
commit Asha "Add product list"
printf 'items = ["kettle", "lamp", "rug", "toaster"]\n' > store.py
git add store.py
commit Asha "Add toaster"
git switch -q -c feature/search
printf 'from store import items\n\ndef search(q):\n    return [i for i in items if q in i]\n' > search.py
git add search.py
commit Ben "Add search"
printf '\ndef count(q):\n    return len(search(q))\n' >> search.py
git add search.py
commit Ben "Add count"
git switch -q main
printf '# Store\n' > README.md
git add README.md
commit Chloe "Add README"
printf 'items = ["kettle", "lamp", "rug", "toaster", "hub"]\n' > store.py
git add store.py
commit Chloe "Add hub"
git switch -q feature/search
""",
    },
    "undo": {
        "title": "Undo mistakes",
        "summary": "Someone committed a secrets file and kept working. Undo it — safely, then the risky way.",
        "steps": [
            "Find the bad commit: `git log --oneline` (“Add API key”)",
            "Safe undo for shared history — a new commit that reverses it: `git revert <hash>`",
            "Throw away uncommitted edits: change notes.txt, then `git restore notes.txt`",
            "Rewrite history (only for unpushed work): `git reset --hard HEAD~1` removes the last commit",
            "Oops? Every move is in `git reflog` — get it back with `git reset --hard <hash>`",
        ],
        "setup": r"""
printf 'Shopping app notes\n' > notes.txt
git add notes.txt
commit Asha "Add notes"
printf 'API_KEY=sk-live-0000-not-a-real-key\n' > secrets.txt
git add secrets.txt
commit Ben "Add API key"
printf 'Shopping app notes\n- add search\n' > notes.txt
git add notes.txt
commit Ben "Plan search"
""",
    },
}


def parse_lab(source: str) -> dict[str, Any]:
    """A lesson's ```git-lab block: `title:` / `goal:` lines, then `--- setup`, `--- checks` (`label :: test`) and
    `--- solution` sections. The browser parses the same format (components/widgets/GitLab.jsx)."""
    lab: dict[str, Any] = {"title": "", "goal": "", "setup": "", "checks": [], "solution": []}
    section = None
    lines: dict[str, list[str]] = {"setup": [], "checks": [], "solution": []}
    for line in source.split("\n"):
        head = line.strip()
        if head.startswith("--- ") and head[4:].strip() in lines:
            section = head[4:].strip()
        elif section:
            lines[section].append(line)
        elif head.lower().startswith("title:"):
            lab["title"] = head[6:].strip()
        elif head.lower().startswith("goal:"):
            lab["goal"] = head[5:].strip()
    lab["setup"] = "\n".join(lines["setup"]).strip("\n")
    for line in lines["checks"]:
        if " :: " in line:
            label, test = line.split(" :: ", 1)
            lab["checks"].append({"label": label.strip(), "test": test.strip()})
    lab["solution"] = [x.strip() for x in lines["solution"] if x.strip()]
    return lab


def scenarios() -> list[dict[str, Any]]:
    return [{"id": k, "title": v["title"], "summary": v["summary"], "steps": v["steps"]} for k, v in SCENARIOS.items()]


# ------------------------------------------------------------------------------------------------ report
REPORT = r"""
G=$'\x1f'
if ! git rev-parse --git-dir >/dev/null 2>&1; then echo "NOREPO"; exit 0; fi
printf 'HEAD%s%s%s%s\n' "$G" "$(git symbolic-ref -q --short HEAD)" "$G" "$(git rev-parse -q --verify HEAD 2>/dev/null)"
gd=$(git rev-parse --git-dir)
[ -f "$gd/MERGE_HEAD" ] && echo "STATE${G}merging"
{ [ -d "$gd/rebase-merge" ] || [ -d "$gd/rebase-apply" ]; } && echo "STATE${G}rebasing"
[ -f "$gd/CHERRY_PICK_HEAD" ] && echo "STATE${G}cherry-picking"
[ -f "$gd/REVERT_HEAD" ] && echo "STATE${G}reverting"
git for-each-ref --format="REF${G}%(refname)${G}%(objectname)" refs/heads refs/tags refs/remotes 2>/dev/null
git log --all --topo-order --max-count=MAXC --format="C${G}%H${G}%P${G}%s${G}%an${G}%aI" 2>/dev/null
# -z: names exactly as they are (no quotes around spaces or accents); a rename lists the new name, then the old one
git status --porcelain=v1 -z 2>/dev/null | while IFS= read -r -d '' e; do
  case "$e" in [RC]?\ *) IFS= read -r -d '' _old;; esac
  printf 'S%s%s\n' "$G" "$e"
done
git -c core.quotepath=false ls-files --cached --others --exclude-standard 2>/dev/null | sort -u | head -n MAXF | while IFS= read -r f; do
  if [ -f "$f" ] && [ ! -L "$f" ]; then
    size=$(wc -c < "$f")
    if [ "$size" -le MAXB ] && ! grep -qI . "$f" 2>/dev/null && [ "$size" -gt 0 ]; then
      printf 'F%s%s%s%s%sbin\n' "$G" "$f" "$G" "$size" "$G"
    elif [ "$size" -le MAXB ]; then
      printf 'F%s%s%s%s%s%s\n' "$G" "$f" "$G" "$size" "$G" "$(base64 -w0 < "$f")"
    else
      printf 'F%s%s%s%s%sbig\n' "$G" "$f" "$G" "$size" "$G"
    fi
  else
    printf 'F%s%s%s0%sgone\n' "$G" "$f" "$G" "$G"
  fi
done
""".replace("MAXC", str(MAX_COMMITS)).replace("MAXF", str(MAX_FILES)).replace("MAXB", str(MAX_FILE_BYTES))


def _parse_report(text: str) -> dict[str, Any]:
    if text.strip() == "NOREPO":
        return {"repo": False, "commits": [], "refs": [], "head": None, "branch": None, "state": None, "status": [], "files": []}
    out: dict[str, Any] = {"repo": True, "commits": [], "refs": [], "head": None, "branch": None, "state": None, "status": [], "files": []}
    for line in text.splitlines():
        parts = line.split(SEP)
        kind = parts[0]
        if kind == "HEAD" and len(parts) >= 3:
            out["branch"] = parts[1] or None
            out["head"] = parts[2] or None
        elif kind == "STATE" and len(parts) >= 2:
            out["state"] = parts[1]
        elif kind == "REF" and len(parts) >= 3:
            name = parts[1]
            for prefix, rtype in (("refs/heads/", "branch"), ("refs/tags/", "tag"), ("refs/remotes/", "remote")):
                if name.startswith(prefix):
                    out["refs"].append({"name": name[len(prefix):], "type": rtype, "target": parts[2]})
        elif kind == "C" and len(parts) >= 6:
            out["commits"].append({"hash": parts[1], "parents": parts[2].split() if parts[2] else [], "subject": parts[3],
                                   "author": parts[4], "date": parts[5]})
        elif kind == "S" and len(parts) >= 2 and len(parts[1]) >= 3:
            code, path = parts[1][:2], parts[1][3:]
            out["status"].append({"code": code, "path": path})
        elif kind == "F" and len(parts) >= 4:
            content, note = None, None
            if parts[3] in ("bin", "big", "gone"):
                note = parts[3]
            else:
                try:
                    content = base64.b64decode(parts[3]).decode("utf-8", errors="replace")
                except (binascii.Error, ValueError):
                    note = "bin"
            out["files"].append({"path": parts[1], "size": int(parts[2] or 0), "content": content, "note": note})
    return out


# -------------------------------------------------------------------------------------------------- run
class GitBoxError(ValueError):
    pass


def _safe_path(path: str) -> str:
    p = PurePosixPath(path.strip())
    if not path.strip() or p.is_absolute() or ".." in p.parts or p.parts[0] == ".git" or len(path) > 200:
        raise GitBoxError(f"Can't write to “{path}” — use a path inside the repository (not .git).")
    return str(p)


def _read_nofollow(path: Path, limit: int) -> bytes | None:
    """Read a file the sandbox produced, refusing links and anything that isn't a regular file."""
    try:
        fd = os.open(path, os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0))
    except OSError:
        return None
    try:
        st = os.fstat(fd)
        if not stat.S_ISREG(st.st_mode) or st.st_size > limit:
            return None
        with os.fdopen(fd, "rb", closefd=False) as fh:
            return fh.read(limit + 1)
    finally:
        os.close(fd)


MAX_CHECKS = 12


def run(command: str = "", state: str | None = None, scenario: str | None = None,
        write: dict[str, str] | None = None, setup: str | None = None, checks: list[str] | None = None) -> dict[str, Any]:
    """Run one command line (may be empty) against the repository in `state` — or a fresh one built from a lesson
    lab's `setup` script or a playground `scenario`. A lab's `checks` (shell tests; exit 0 = passed) run afterwards.

    Returns {stdout, stderr, exit_code, duration_ms, state, graph, checks} — `state` is the new packed repository."""
    if checks and len(checks) > MAX_CHECKS:
        raise GitBoxError(f"A lab can have at most {MAX_CHECKS} checks.")
    tmp = _new_tmp("git_")
    try:
        repo = tmp / "repo"
        env = {**_sandbox_env(tmp), "USER": "learner", "SHELL": "/bin/bash", "TERM": "dumb", "TZ": "Asia/Kolkata",
               "GIT_PAGER": "cat", "PAGER": "cat", "GIT_EDITOR": "true", "EDITOR": "true", "VISUAL": "true",
               "GIT_SEQUENCE_EDITOR": "true", "GIT_MERGE_AUTOEDIT": "no", "GIT_TERMINAL_PROMPT": "0"}
        # the sandbox user creates (and so owns) the repository folder — git refuses to work in one owned by someone else
        _run(["mkdir", "repo"], cwd=tmp, env=env, timeout=TIMEOUT)
        if not repo.is_dir():
            repo.mkdir()                                       # local development without the sandbox user
        # 1. the repository: unpack the browser's copy, or build a scenario — inside the sandbox
        if state:
            try:
                blob = base64.b64decode(state, validate=True)
            except (binascii.Error, ValueError) as e:
                raise GitBoxError("The saved repository is damaged — reset the playground.") from e
            if len(blob) > MAX_STATE_BYTES:
                raise GitBoxError("The repository is too large (2 MB limit) — reset the playground.")
            name = f".in_{secrets.token_hex(8)}.tgz"
            (tmp / name).write_bytes(blob)
            os.chmod(tmp / name, 0o644)
            proc = _run(["tar", "-xzf", f"../{name}", "--no-same-owner", "--no-same-permissions"], cwd=repo, env=env, timeout=TIMEOUT)
            if proc.returncode != 0:
                raise GitBoxError("The saved repository couldn't be opened — reset the playground.")
        else:
            if setup is not None:
                script = setup
            else:
                spec = SCENARIOS.get(scenario or "basics")
                if spec is None:
                    raise GitBoxError(f"Unknown scenario “{scenario}”.")
                script = spec["setup"]
            proc = _run(["bash", "-c", _PRELUDE + script], cwd=repo, env=env, timeout=TIMEOUT)
            if proc.returncode != 0:
                raise GitBoxError("The scenario failed to build: " + (proc.stderr or proc.stdout)[-300:])
        # 2. a file saved from the editor: copied in by the sandbox user, so links can't point it elsewhere
        if write:
            path = _safe_path(write.get("path", ""))
            src = f".w_{secrets.token_hex(8)}"
            (tmp / src).write_text(write.get("content", ""), encoding="utf-8")
            os.chmod(tmp / src, 0o644)
            proc = _run(["bash", "-c", 'mkdir -p -- "$(dirname -- "$1")" && rm -f -- "$1" && cp -- "$2" "$1"', "_", path, f"../{src}"],
                        cwd=repo, env=env, timeout=TIMEOUT)
            if proc.returncode != 0:
                raise GitBoxError(f"Couldn't save {path}: {(proc.stderr or '').strip()[:200]}")
        # 3. the command
        started = time.perf_counter()
        out, err, code = "", "", 0
        if command.strip():
            try:
                proc = _run(["bash", "-c", command], cwd=repo, env=env, timeout=TIMEOUT)
                out, err, code = proc.stdout, proc.stderr, proc.returncode
            except subprocess.TimeoutExpired as exc:
                out = exc.stdout if isinstance(exc.stdout, str) else (exc.stdout or b"").decode(errors="replace")
                err, code = f"⏱️ Stopped after {TIMEOUT} seconds — was the command waiting for input?", -1
        duration = round((time.perf_counter() - started) * 1000)
        if code and "empty commit message" in err:      # editors are off here: say how to give the message
            err += 'Editors are switched off in this playground — give the message with -m: git commit -m "Describe the change"\n'
        # 4. lab checks, report, pack
        results = None
        if checks:
            script = "\n".join(f'( {c}\n) >/dev/null 2>&1 </dev/null && echo "CHK{i}=1" || echo "CHK{i}=0"' for i, c in enumerate(checks))
            out_c = _run(["bash", "-c", script], cwd=repo, env=env, timeout=TIMEOUT).stdout
            passed = {line.split("=")[0]: line.endswith("=1") for line in out_c.splitlines() if line.startswith("CHK")}
            results = [passed.get(f"CHK{i}", False) for i in range(len(checks))]
        report = _run(["bash", "-c", REPORT], cwd=repo, env=env, timeout=TIMEOUT)
        packed = f".out_{secrets.token_hex(8)}.tgz"
        proc = _run(["tar", "-czf", f"../{packed}", "."], cwd=repo, env=env, timeout=TIMEOUT)
        blob = _read_nofollow(tmp / packed, MAX_STATE_BYTES) if proc.returncode == 0 else None
        if blob is None:
            raise GitBoxError("The repository grew past 2 MB — that command was undone. Delete big files, or reset.")
        return {
            "stdout": out[-20000:], "stderr": err[-8000:], "exit_code": code, "duration_ms": duration,
            "state": base64.b64encode(blob).decode(), "graph": _parse_report(report.stdout), "checks": results,
        }
    finally:
        _cleanup(tmp)
