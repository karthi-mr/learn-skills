"""Grades project submissions against the criteria declared in a module's YAML.

Criterion types
---------------
static  – regex checks over the submitted source code
          patterns:      every regex must match
          any:           at least one regex must match
          not_patterns:  none may match
          files:         these relative paths must exist
http    – a list of HTTP steps executed against the learner's app (see runner.py)
pytest  – runs the learner's own test-suite; passes if it is green and has
          at least `min_tests` tests
vitest  – hidden JavaScript/React tests (Vitest + React Testing Library, jsdom). Tests import the
          learner's files via `@submission/...`. Suites that can use the learner's code through a proxy
          run in one Vitest batch apart from it (js_rpc.mjs), the rest in another (see vitest_isolation).
tsc     – strict TypeScript type-check of the submission (`files:` optional list to check)
"""

from __future__ import annotations

import contextlib
import functools
import json
import logging
import os
import re
import shutil
import struct
import subprocess
import sys
import tempfile
import threading
import zipfile
from collections.abc import Iterator
from pathlib import Path
from typing import Any

from ..config import get_settings
from . import strict_eq, unit_rpc

settings = get_settings()
MAX_UNZIPPED = 10 * 1024 * 1024
SINGLE_FILE_TYPES = (".py", ".sh", ".js", ".jsx", ".ts", ".tsx", ".yml", ".yaml")
SOURCE_GLOBS = ("*.py", "*.sh", "*.js", "*.jsx", "*.ts", "*.tsx", "*.css", "*.yml", "*.yaml")
IGNORED_DIRS = {"__pycache__", ".venv", "venv", "env", ".git", "node_modules", ".pytest_cache", "__MACOSX"}


class SubmissionError(ValueError):
    pass


# ---------------------------------------------------------------------------------------------
# Sandbox: in the Docker image, learner code runs as a separate unprivileged user (SANDBOX_UID)
# so it can't read the API server's secrets (/proc/<pid>/environ), modify the app, or signal the
# server. The server keeps only CAP_SETUID/CAP_SETGID (see the Dockerfile) and uses `setpriv` to
# switch user and drop every capability; `prlimit` caps processes, file sizes and heap memory, and `timeout` kills
# the whole process group. Without SANDBOX_UID (local development) code runs as the current user.
log = logging.getLogger("skillforge.sandbox")
SANDBOX = settings.sandbox_uid is not None
if SANDBOX:
    os.umask(0)  # files created for a run must be usable — and removable — by both users
    settings.sandbox_tmp.mkdir(mode=0o711, parents=True, exist_ok=True)
    os.chmod(settings.sandbox_tmp, 0o711)  # others may enter a run dir they know, but can't list them

# Every run gets its own user from a pool (SANDBOX_UID+1 … SANDBOX_UID+SANDBOX_UID_POOL), and its folder is
# private to that user and the server (a POSIX ACL). So one learner's code can't read another learner's files —
# not even through /proc/<pid>/cwd — or signal their processes. SANDBOX_UID itself only runs the start-up probes.
# Where the filesystem has no ACLs, runs fall back to sharing SANDBOX_UID (logged at start-up).
_RUN_UIDS: dict[str, int] = {}          # run folder → the uid its code runs as
_uid_lock = threading.Lock()
_uid_next = 0
ISOLATED = SANDBOX and settings.sandbox_uid_pool > 0


def _acl(entries: list[tuple[int, int, int]]) -> bytes:
    """A Linux POSIX ACL xattr value: version 2, then (tag, permissions, id) entries."""
    return struct.pack("<I", 2) + b"".join(struct.pack("<HHI", tag, perm, ident) for tag, perm, ident in entries)


_ANY = 0xFFFFFFFF
_USER_OBJ, _USER, _GROUP_OBJ, _MASK, _OTHER = 0x01, 0x02, 0x04, 0x10, 0x20


def _make_private(path: Path, uid: int, *more: int) -> None:
    """Only the server and `uid` (and `more`) may enter this folder. Nothing inside carries an ACL, so file permissions
    there behave exactly as on any Linux machine (the Linux course checks them); other users simply can't get in."""
    users = [(_USER, 7, u) for u in sorted({uid, *more})]
    access = [(_USER_OBJ, 7, _ANY), *users, (_GROUP_OBJ, 0, _ANY), (_MASK, 7, _ANY), (_OTHER, 0, _ANY)]
    os.chmod(path, 0o700)
    os.setxattr(path, "system.posix_acl_access", _acl(access))


def _lease_uid() -> int:
    """The next free uid of the pool, round-robin so a uid isn't reused straight away."""
    global _uid_next
    with _uid_lock:
        busy = set(_RUN_UIDS.values())
        for _ in range(settings.sandbox_uid_pool):
            _uid_next = _uid_next % settings.sandbox_uid_pool + 1
            uid = settings.sandbox_uid + _uid_next
            if uid not in busy:
                return uid
    raise SubmissionError("The server is busy running other learners' code — try again in a moment.")


def _uid_for(path: str | os.PathLike[str] | None) -> int | None:
    """The uid of the run folder that holds `path` (None: the shared SANDBOX_UID)."""
    if path is None or not _RUN_UIDS:
        return None
    p = Path(path)
    for candidate in (p, *p.parents):
        uid = _RUN_UIDS.get(str(candidate))
        if uid is not None:
            return uid
    return None


def _new_tmp(prefix: str) -> Path:
    """A fresh working directory for one run (unguessable name), private to the server and the run's own user."""
    global ISOLATED
    if not SANDBOX:
        return Path(tempfile.mkdtemp(prefix=prefix))
    path = Path(tempfile.mkdtemp(prefix=prefix, dir=settings.sandbox_tmp))
    if ISOLATED:
        uid = _lease_uid()
        try:
            _make_private(path, uid)
        except OSError as exc:
            ISOLATED = False
            log.error("code sandbox: no ACLs on %s (%s) — runs share uid %s", settings.sandbox_tmp, exc, settings.sandbox_uid)
        else:
            with _uid_lock:
                _RUN_UIDS[str(path)] = uid
            return path
    os.chmod(path, 0o777)
    return path


# Node.js 26 reserves address space for compiled code when it starts, 512 MB on Intel and AMD and 256 MB on ARM, and uses
# little of it. It counts towards the memory limit, so Node programs get that much more: the memory left for the code stays the same.
NODE_CODE_RESERVATION = 512 * 1024 * 1024


def _sandboxed(cmd: list[str], timeout: float, uid: int | None = None) -> list[str]:
    if not SANDBOX:
        return cmd
    uid = uid or settings.sandbox_uid
    gid = uid if uid != settings.sandbox_uid else settings.sandbox_gid
    limit = settings.sandbox_max_memory_bytes + (NODE_CODE_RESERVATION if cmd[0] == "node" else 0)
    memory = str(limit)
    if any(str(c).endswith(MONGO_SCRIPT) for c in cmd):      # soft:hard - mongo_run.py uses the hard limit for mongod only
        memory += f":{max(MONGO_MAX_MEMORY_BYTES, settings.sandbox_max_memory_bytes)}"
    return [
        "setpriv", f"--reuid={uid}", f"--regid={gid}", "--clear-groups",
        "--inh-caps=-all", "--ambient-caps=-all", "--",
        "prlimit", f"--nproc={settings.sandbox_max_procs}", f"--fsize={settings.sandbox_max_file_bytes}",
        f"--data={memory}", "--core=0", "--",
        "timeout", "--kill-after=2", str(int(timeout)), *cmd,
    ]


# Code that uses MongoDB gets a private server for its run (mongo_run.py starts it, inside the sandbox). At most a few
# run at once: each takes about 200 MB.
MONGO_RUN = (Path(__file__).parent / "mongo_run.py").read_text(encoding="utf-8")
MONGO_SCRIPT = ".mongo_run.py"
# mongod reserves 1.07 GB of address space at start-up on Intel and AMD (0.78 GB on ARM) and uses about 200 MB of it
MONGO_MAX_MEMORY_BYTES = 4 * 1024**3
MONGO_EXTRA_SECONDS = 20                                 # added to a run's time limit: starting takes under 1 s, longer when busy
USES_MONGO = re.compile(r"\bMONGODB_URI\b|^\s*(?:from|import)\s+(?:pymongo|beanie|gridfs)\b", re.M)
_mongo_slots = threading.BoundedSemaphore(4)


def uses_mongo(*sources: str) -> bool:
    return any(USES_MONGO.search(s) for s in sources)


def project_uses_mongo(root: Path) -> bool:
    return any(uses_mongo(p.read_text(encoding="utf-8", errors="replace")) for p in root.rglob("*.py")
               if p.is_file() and not any(part in IGNORED_DIRS for part in p.parts))


def with_mongo(tmp: Path, cmd: list[str]) -> list[str]:
    """`cmd` with a MongoDB server of its own, whose address it finds in MONGODB_URI."""
    script = tmp / MONGO_SCRIPT
    if not script.exists():
        script.write_text(MONGO_RUN, encoding="utf-8")
    return [sys.executable, "-I", str(script), *cmd]


@contextlib.contextmanager
def mongo_slot(needed: bool = True) -> Iterator[None]:
    if not needed:
        yield
        return
    if not _mongo_slots.acquire(timeout=30):
        raise SubmissionError("The server is busy running other learners' code — try again in a moment.")
    try:
        yield
    finally:
        _mongo_slots.release()


SANDBOX_BROKEN: str | None = None  # set by sandbox_self_check() when isolation can't be guaranteed


def _run(cmd: list[str], *, timeout: float, **kwargs: Any) -> subprocess.CompletedProcess[str]:
    """Run learner-controlled code (sandboxed in Docker). Raises TimeoutExpired like subprocess.run."""
    import time as _time

    if SANDBOX_BROKEN:
        raise SubmissionError("Code execution is disabled on this server: " + SANDBOX_BROKEN)

    from .. import metrics

    started = _time.monotonic()
    uid = _uid_for(kwargs.get("cwd"))
    with metrics.sandbox_run(metrics.sandbox_kind(cmd)) as run:
        proc = subprocess.run(_sandboxed(cmd, timeout, uid), capture_output=True, text=True, timeout=timeout + 10, **kwargs)
        if SANDBOX and proc.returncode in (124, 137) and _time.monotonic() - started >= timeout - 0.5:
            raise subprocess.TimeoutExpired(cmd, timeout, output=proc.stdout, stderr=proc.stderr)
        run["outcome"] = "ok" if proc.returncode == 0 else "nonzero"
    return proc


PRACTICE_FILES = Path(__file__).parent / "practice_files"    # the Bash playground's starting file tree
SAMPLE_DATA = Path(__file__).parent / "sample_data"          # CSVs the notebook playground can read (data/*.csv)


def copy_tree(src: Path, dst: Path) -> None:
    """Copy a read-only resource tree into a run directory, writable by the sandbox user (so rm / sed -i work)."""
    shutil.copytree(src, dst, dirs_exist_ok=True)
    os.chmod(dst, 0o777)
    for p in dst.rglob("*"):
        os.chmod(p, 0o777 if p.is_dir() or os.access(p, os.X_OK) else 0o666)


def resource_files(root: Path, max_chars: int = 6000) -> list[dict[str, Any]]:
    """The files of a resource tree, for showing them in the Playground (text, truncated)."""
    out = []
    for p in sorted(root.rglob("*")):
        if p.is_file() and not p.name.startswith("."):
            text = p.read_text(encoding="utf-8", errors="replace")
            out.append({"path": p.relative_to(root).as_posix(), "bytes": p.stat().st_size, "lines": text.count("\n"),
                        "content": text[:max_chars], "truncated": len(text) > max_chars})
    return out


def _cleanup(path: Path) -> None:
    uid = _uid_for(path)
    if uid is not None:  # stop anything the run left behind (a background job), so the uid is clean for reuse
        subprocess.run(_sandboxed(["kill", "-9", "-1"], 10, uid), capture_output=True, timeout=20)
    shutil.rmtree(path, ignore_errors=True)
    if SANDBOX and path.exists():  # learner code may have created files only the sandbox user can delete
        subprocess.run(_sandboxed(["rm", "-rf", str(path)], 30, uid), capture_output=True, timeout=40)
        shutil.rmtree(path, ignore_errors=True)
    if SANDBOX:
        _remove_shared_tmp_files(uid)
    if uid is not None:
        with _uid_lock:
            _RUN_UIDS.pop(str(path), None)


SHARED_TMP = ("/tmp", "/var/tmp", "/dev/shm")       # writable by every run user, and not part of any run's folder


def _remove_shared_tmp_files(uid: int | None) -> None:
    """Delete what a run left in the shared temp folders, so it can't fill the disk over many runs or be read by
    another learner's run. With its own uid: everything that uid owns (the run is over). On the shared uid (no
    separate uids): only files older than 15 minutes, since other runs may be using that uid right now."""
    age = [] if uid is not None else ["-mmin", "+15"]
    cmd = ["find", *SHARED_TMP, "-xdev", "-mindepth", "1", "-not", "-path", f"{settings.sandbox_tmp}/*",
           "-user", str(uid or settings.sandbox_uid), *age, "-delete"]
    try:
        subprocess.run(_sandboxed(cmd, 30, uid), capture_output=True, timeout=40)
    except (OSError, subprocess.SubprocessError):
        log.warning("code sandbox: couldn't clear a run's files from the shared temp folders")


def sandbox_self_check() -> str:
    """Verify at startup that learner code really runs as the sandbox user without capabilities.
    If it doesn't, all code execution is refused (fail closed)."""
    global SANDBOX_BROKEN
    if not SANDBOX:
        return "disabled (local development: learner code runs as the current user)"
    try:
        result = _probe_sandbox()
    except Exception as exc:  # noqa: BLE001 — any failure means we can't trust isolation
        SANDBOX_BROKEN = str(exc)
        raise
    SANDBOX_BROKEN = None
    return result


def _probe_sandbox() -> str:
    probe = _run(["sh", "-c", "id -u; grep -E '^Cap(Prm|Eff|Amb):' /proc/self/status"], timeout=10)
    words = probe.stdout.split()  # "<uid> CapPrm: <hex> CapEff: <hex> CapAmb: <hex>"
    if probe.returncode != 0 or not words or words[0] != str(settings.sandbox_uid):
        raise RuntimeError(f"code sandbox is not working: {probe.stdout!r} {probe.stderr!r}")
    if any(int(value, 16) for value in words[2::2]):
        raise RuntimeError(f"code sandbox still has capabilities: {probe.stdout!r}")
    network = _probe_sandbox_network()
    if network != "no network" and settings.sandbox_require_no_network:
        raise RuntimeError(f"code sandbox can reach the network ({network}) — is the NET_ADMIN capability granted?")
    if network != "no network":
        log.warning("code sandbox: learner code can reach the network (%s)", network)
    exposed = _run(["bash", "-c", f'test -r "{settings.content_dir}" && echo content; '
                    f'for f in /backups/* "{settings.backup_dir}"/*; do test -r "$f" && test -f "$f" && echo backups && break; done; '
                    'exec 3<>/dev/tcp/127.0.0.1/8000 2>/dev/null && echo api'], timeout=10).stdout.split()
    if exposed:
        log.warning("code sandbox: learner code can reach %s — rebuild the image (the content folder should be "
                    "closed, and the API port firewalled) and update docker-compose.yml (backups belong at "
                    "/code/backups)", " and ".join(exposed))
    isolation = (f"a separate user per run from uids {settings.sandbox_uid + 1}–{settings.sandbox_uid + settings.sandbox_uid_pool}"
                 if ISOLATED and _probe_isolation() else f"shared uid {settings.sandbox_uid}")
    return f"enabled ({isolation}, no capabilities, {network})"


def _probe_isolation() -> bool:
    """Two runs at once: the second must not be able to read the first one's folder."""
    first, second = _new_tmp("probe_"), _new_tmp("probe_")
    try:
        if not ISOLATED:
            return False
        (first / "secret").write_text("x")
        proc = _run(["cat", str(first / "secret")], cwd=second, timeout=10)
        own = _run(["cat", "secret"], cwd=first, timeout=10)
        if proc.returncode == 0 or own.stdout != "x":
            raise RuntimeError(f"run folders are not private to their run (other: {proc.returncode}, own: {own.stdout!r})")
        return True
    finally:
        _cleanup(first)
        _cleanup(second)


def _probe_sandbox_network() -> str:
    """Check that learner code can't send anything over the network. The firewall (sandbox-firewall.sh) drops
    the sandbox user's non-TCP packets, so sending a UDP datagram fails at once with "Operation not permitted";
    if it goes out, the firewall isn't there. 192.0.2.1 is a reserved test address (nothing listens there)."""
    code = ("import socket\ns = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)\n"
            "try:\n    s.sendto(b'probe', ('192.0.2.1', 9)); print('open')\n"
            "except PermissionError:\n    print('blocked')\n"
            "except OSError as e:\n    print(type(e).__name__)")
    probe = _run([sys.executable, "-I", "-c", code], timeout=10)
    result = probe.stdout.strip()
    return "no network" if result == "blocked" else f"network reachable ({result or probe.stderr.strip()[:80]})"

def _safe_extract(zip_bytes: bytes, dest: Path) -> None:
    import io

    try:
        zf = zipfile.ZipFile(io.BytesIO(zip_bytes))
    except zipfile.BadZipFile as exc:
        raise SubmissionError("The uploaded file is not a valid .zip archive") from exc
    total = 0
    for info in zf.infolist():
        parts = Path(info.filename).parts
        if info.is_dir() or any(p in IGNORED_DIRS for p in parts) or (parts and parts[-1].startswith("._")):
            continue  # skip folders, virtualenvs/caches and macOS "._" metadata files
        target = (dest / info.filename).resolve()
        if not target.is_relative_to(dest.resolve()):
            raise SubmissionError("Archive contains unsafe paths")
        total += info.file_size
        if total > MAX_UNZIPPED:
            raise SubmissionError("Archive is too large once extracted (10 MB max)")
        target.parent.mkdir(parents=True, exist_ok=True)
        with zf.open(info) as src, target.open("wb") as out:
            shutil.copyfileobj(src, out)


def _find_root(extract_dir: Path, entrypoint: str) -> Path:
    """Locate the folder that contains the entrypoint (zips often have a wrapper dir)."""
    candidates = [p for p in extract_dir.rglob(Path(entrypoint).name) if str(p).endswith(entrypoint)]
    candidates = [c for c in candidates if not any(part in IGNORED_DIRS for part in c.parts)]
    if not candidates:
        raise SubmissionError(f"Could not find `{entrypoint}` in your upload")
    best = min(candidates, key=lambda p: len(p.parts))
    root = best
    for _ in Path(entrypoint).parts:
        root = root.parent
    return root


def prepare_workdir(filename: str, data: bytes, entrypoint: str) -> tuple[Path, Path]:
    """Return (tempdir, project_root)."""
    tmp = _new_tmp("grade_")
    lower = filename.lower()
    if lower.endswith(".zip"):
        _safe_extract(data, tmp / "src")
        root = _find_root(tmp / "src", entrypoint)
    elif lower.endswith(SINGLE_FILE_TYPES):
        if "/" in entrypoint:
            raise SubmissionError(f"This project expects a .zip containing `{entrypoint}`")
        root = tmp / "src"
        root.mkdir()
        (root / entrypoint).write_bytes(data)
    else:
        raise SubmissionError("Please upload a single " + "/".join(SINGLE_FILE_TYPES) + " file or a .zip archive")
    return tmp, root


def _checked_files(root: Path, pattern: str) -> str | None:
    """The text a file-scoped static check reads: one file, or every file a glob such as `src/**/*.ts` matches
    (a multi-file project), joined; your own test files are left out. None when nothing matches."""
    if not any(ch in pattern for ch in "*?["):
        target = root / pattern
        return target.read_text(encoding="utf-8", errors="replace") if target.is_file() else None
    files = sorted(p for p in root.glob(pattern)
                   if p.is_file() and not any(part in IGNORED_DIRS for part in p.relative_to(root).parts)
                   and not re.search(r"\.(test|spec)\.[cm]?[jt]sx?$|(^|/)tests?/|(^|/)test_[^/]*\.py$", p.relative_to(root).as_posix()))
    if not files:
        return None
    return "\n".join(f"// ==== {p.relative_to(root)} ====\n" + p.read_text(encoding="utf-8", errors="replace") for p in files)


def _all_source(root: Path) -> str:
    chunks = []
    for p in sorted({f for g in SOURCE_GLOBS for f in root.rglob(g)}):
        if any(part in IGNORED_DIRS for part in p.parts):
            continue
        try:
            chunks.append(f"# ==== {p.relative_to(root)} ====\n" + p.read_text(encoding="utf-8", errors="replace"))
        except OSError:
            pass
    return "\n".join(chunks)


GITCONFIG = """[user]
\tname = Learner
\temail = learner@example.com
[init]
\tdefaultBranch = main
[advice]
\tdetachedHead = false
\tskippedCherryPicks = false
[core]
\tpager = cat
[color]
\tui = false
"""


def _ensure_gitconfig(home: Path) -> None:
    """Default identity/branch for git in lessons and graders; learners can still override it with git config."""
    cfg = home / ".gitconfig"
    try:
        if home.is_dir() and not cfg.exists():
            cfg.write_text(GITCONFIG, encoding="utf-8")
            cfg.chmod(0o666)
    except OSError:
        pass


def _sandbox_env(home: Path) -> dict[str, str]:
    _ensure_gitconfig(home)
    tmpdir = home / ".tmp"          # the run's own temp folder: /tmp is shared by every run user
    try:
        tmpdir.mkdir(mode=0o777, exist_ok=True)
    except OSError:
        tmpdir = Path(tempfile.gettempdir())
    return {
        "PATH": os.environ.get("PATH", "/usr/bin:/bin"),
        "HOME": str(home),
        "TMPDIR": str(tmpdir),
        "PYTHONDONTWRITEBYTECODE": "1",
        "PYTHONUNBUFFERED": "1",
        "LANG": "C.UTF-8",
        # Maths libraries (numpy/scipy/sklearn) start one thread — and reserve a buffer — per CPU core;
        # on a big machine that alone exceeds the sandbox's memory cap. Two threads is plenty for lessons.
        "OPENBLAS_NUM_THREADS": "2",
        "OMP_NUM_THREADS": "2",
        "MKL_NUM_THREADS": "2",
    }


@functools.lru_cache(maxsize=1)
def _node_options() -> str:
    """Node 25+ has a `localStorage` of its own that stays undefined without a file to store it in. It would hide jsdom's,
    so projects and DOM lessons that use localStorage would fail. (Older versions don't know the switch.)"""
    try:
        major = subprocess.run(["node", "-p", "process.versions.node.split('.')[0]"], capture_output=True, text=True, timeout=20).stdout
        return "--no-experimental-webstorage" if int(major) >= 25 else ""
    except (OSError, ValueError, subprocess.SubprocessError):
        return ""


def _node_env(home: Path) -> dict[str, str]:
    """The sandbox's environment for running learner JavaScript."""
    options = _node_options()
    return {**_sandbox_env(home), **({"NODE_OPTIONS": options} if options else {})}


def run_http_checks(root: Path, module: str, checks: list[dict], tmp: Path) -> dict[str, Any]:
    """The learner's app answers requests in its own sandboxed process; the checks run here (http_checks.py)."""
    from . import http_checks

    return http_checks.run(root, module, checks, tmp, settings.grader_timeout_seconds)


# The in-process runner: the learner's own test-suite, and hidden tests that run the learner's code as programs
# (subprocess) or are marked `isolation: in-process` (see run_unit). Learner code can run inside this test process,
# so pytest's exit code (or a results file it could write) can't be trusted on its own: `os._exit(0)` at import time
# would "pass" everything. This runner reads a one-time secret from stdin before any learner code is imported, counts
# the outcomes itself, and writes them with the secret only after pytest returns. No results file with the right
# secret = nothing passed. It also makes itself non-dumpable, so the learner's programs it starts (same user) can't
# trace it or read its memory, and takes hidden test files off the disk once they are collected.
SEALED_PYTEST = r"""
import json, sys
try:
    import ctypes
    ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)          # PR_SET_DUMPABLE 0: no ptrace / /proc/<pid>/mem for the same user
except Exception:
    pass
#STRICT_HELPER#

# the modules that run a test and report its outcome
_WATCHED = {"_pytest.runner", "_pytest.python", "_pytest.reports", "_pytest.main", "_pytest.outcomes",
            "pluggy._hooks", "pluggy._callers", "pluggy._manager", "pluggy._result"}
_BLOCKED = {"gc.get_objects", "gc.get_referrers", "gc.get_referents", "sys._current_frames", "sys._current_exceptions",
            "sys.settrace", "sys.setprofile", "ctypes.dlopen", "ctypes.dlsym", "ctypes.cdata", "ctypes.addressof"}


def _snapshot():
    # every function and class method of the modules that run tests and report results, as loaded now: if submitted
    # code swaps one out (to make failing tests report a pass), the run is void
    snap = {}
    for name in _WATCHED:
        mod = sys.modules.get(name)
        if mod is None:
            continue
        for key, value in list(vars(mod).items()):
            if callable(value):
                snap[(name, key)] = value
            if isinstance(value, type) and getattr(value, "__module__", "") == name:
                for ckey, cvalue in list(vars(value).items()):
                    if callable(cvalue) or isinstance(cvalue, (staticmethod, classmethod, property)):
                        snap[(name, key, ckey)] = cvalue
    return snap


def _changed(snap):
    for key, value in snap.items():
        mod = sys.modules.get(key[0])
        holder = mod if len(key) == 2 else (vars(mod).get(key[1]) if mod is not None else None)
        current = (vars(holder) if holder is not None else {}).get(key[-1])
        if current is not value:
            return ".".join(key)
    return None


def _main():
    nonce = sys.stdin.readline().strip()
    out_path, root, hidden, *args = sys.argv[1:]
    import os, linecache
    import pytest
    import _pytest.runner, _pytest.python, _pytest.reports, _pytest.main, _pytest.outcomes, pluggy  # noqa: E401,F401
    dumps, open_ = json.dumps, open
    counts = {"passed": 0, "failed": 0, "errors": 0, "skipped": 0, "collected": 0}
    import types
    _sf_snapshot, _sf_same = _sf_make_same_kind()
    _sf_snapshot()                       # everything loaded so far is the grader's, not the learner's
    strict = types.ModuleType("_sf_strict")
    strict.same_kind = _sf_same
    sys.modules["_sf_strict"] = strict
    strict_code = _sf_same.__code__
    items = []
    snap = _snapshot()
    tampered = []

    def _strict_changed():
        # the strict == of the hidden tests (strict_eq.py) must still be the grader's own
        if sys.modules.get("_sf_strict") is not strict or vars(strict).get("same_kind") is not _sf_same \
                or _sf_same.__code__ is not strict_code:
            return "_sf_strict.same_kind"
        for item in items:
            mod = getattr(item, "module", None)
            if mod is not None and "_sf_same_kind" in vars(mod) and vars(mod)["_sf_same_kind"] is not _sf_same:
                return f"{mod.__name__}._sf_same_kind"
        return None

    def _guard(event, args):
        # tools for digging through the grader's own memory (to find the secret or the counters) are off here
        if event in _BLOCKED:
            raise RuntimeError(f"{event} is not available while your code is graded")

    sys.addaudithook(_guard)

    class _Count:
        def pytest_collection_finish(self, session):
            counts["collected"] = len(session.items)
            items.extend(session.items)
            if hidden:                  # the hidden tests are in memory now: off the disk, before any test runs
                for name in os.listdir(hidden):
                    path = os.path.join(hidden, name)
                    if name.endswith(".py") and os.path.isfile(path):
                        with open_(path, encoding="utf-8") as fh:
                            lines = fh.read().splitlines(True)
                        linecache.cache[path] = (sum(map(len, lines)), None, lines, path)
                        os.unlink(path)

        def pytest_collectreport(self, report):
            if report.failed:
                counts["errors"] += 1

        def pytest_runtest_logreport(self, report):
            what = _changed(snap) or _strict_changed()
            if what and not tampered:
                tampered.append(what)
            if report.failed:
                counts["failed" if report.when == "call" else "errors"] += 1
            elif report.passed and report.when == "call":
                counts["passed"] += 1
            elif report.skipped:
                counts["skipped"] += 1

    sys.path.insert(0, root)            # after pytest is imported: a learner's pytest.py can't stand in for it
    code = int(pytest.main(args, plugins=[_Count()]))
    what = _changed(snap) or _strict_changed()
    if what and not tampered:
        tampered.append(what)
    if tampered:
        sys.__stderr__.write(f"\nThe grader's test runner was modified ({tampered[0]}), so no test counts.\n")
        counts["passed"], counts["errors"] = 0, counts["errors"] + 1
    with open_(out_path, "w", encoding="utf-8") as fh:
        fh.write(dumps({"nonce": nonce, "exit": code, **counts}))

_main()
"""


def _sealed_pytest(tmp: Path, cwd: Path, root: Path, args: list[str], timeout: float, hidden: Path | None = None,
                   ) -> tuple[subprocess.CompletedProcess[str], dict[str, int] | None]:
    """Run pytest in the sandbox; returns the process and its sealed counts (None: it didn't finish honestly)."""
    import secrets

    script, out = tmp / ".sf_pytest.py", tmp / f".sf_{secrets.token_hex(8)}.json"
    script.write_text(SEALED_PYTEST.replace("#STRICT_HELPER#", strict_eq.HELPER), encoding="utf-8")
    nonce = secrets.token_hex(16)
    cmd = [sys.executable, "-I", str(script), str(out), str(root), str(hidden or ""), "-q", "--no-header",
           "-p", "no:cacheprovider", *args]
    mongo = project_uses_mongo(root)
    with mongo_slot(mongo):
        proc = _run(with_mongo(tmp, cmd) if mongo else cmd, cwd=cwd, env={**_sandbox_env(tmp), "PYTHONPATH": str(root)},
                    input=nonce + "\n", timeout=timeout + (MONGO_EXTRA_SECONDS if mongo else 0))
    try:
        sealed = json.loads(out.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return proc, None
    finally:
        out.unlink(missing_ok=True)
    if not isinstance(sealed, dict) or sealed.pop("nonce", None) != nonce:
        return proc, None
    return proc, {k: int(sealed.get(k, 0)) for k in ("exit", "passed", "failed", "errors", "skipped", "collected")}


def _all_passed(counts: dict[str, int] | None) -> bool:
    return (counts is not None and counts["exit"] == 0 and counts["failed"] == 0 and counts["errors"] == 0
            and counts["passed"] > 0)


def run_pytest(root: Path, tmp: Path, min_tests: int) -> tuple[bool, str]:
    try:
        proc, counts = _sealed_pytest(tmp, root, root, ["-x"], settings.grader_timeout_seconds * 2)
    except subprocess.TimeoutExpired:
        return False, "pytest timed out"
    out = (proc.stdout + proc.stderr)[-1500:]
    if counts is None:
        return False, f"pytest stopped before it finished (exit code {proc.returncode}).\n{out}"
    if not _all_passed(counts):
        return False, f"pytest failed (exit code {counts['exit']}).\n{out}"
    if counts["passed"] < min_tests:
        return False, f"Found {counts['passed']} passing test(s); at least {min_tests} required.\n{out}"
    return True, f"{counts['passed']} tests passed"


def run_mutant(root: Path, tmp: Path, mutation: dict) -> tuple[bool, str]:
    """Plant a known bug in a copy of the project; the learner's tests must now FAIL."""
    mutant_root = tmp / f"mutant_{abs(hash(json.dumps(mutation, sort_keys=True))) % 10**8}"
    shutil.copytree(root, mutant_root, ignore=shutil.ignore_patterns(*IGNORED_DIRS, "*.db"))
    target = mutant_root / mutation["file"]
    if not target.exists():
        return False, f"`{mutation['file']}` is missing — keep the starter app in your zip."
    text = target.read_text(encoding="utf-8")
    if mutation["replace"] not in text:
        return False, f"Could not plant the bug because `{mutation['file']}` was modified. Keep the starter app unchanged."
    target.write_text(text.replace(mutation["replace"], mutation["with"], int(mutation.get("count", -1))), encoding="utf-8")
    try:
        _, counts = _sealed_pytest(tmp, mutant_root, mutant_root, ["-x"], settings.grader_timeout_seconds * 2)
    except subprocess.TimeoutExpired:
        return True, "caught (timeout)"
    if counts is not None and (counts["failed"] or counts["errors"]):
        return True, "caught"
    return False, "Your tests still pass with this bug planted — add a test that would catch it."


# Hidden unit tests that start the learner's code as programs (a shell script, a CLI) already keep it out of the test
# process; the rest import the learner's modules, and run in two processes (unit_rpc.py).
RUNS_PROGRAMS = re.compile(r"\b(subprocess|os\.system|os\.popen|os\.exec\w*|os\.spawn\w*|pty)\b")
TOO_LONG = "Your code took too long (infinite loop or very slow algorithm?)"


def unit_isolation(c: dict) -> str:
    """How a hidden unit test runs:
    * "separate" (the default): the learner's code in its own sandboxed process, serving a proxy; the tests in a
      checker process, as another user, that the learner's code can't reach (unit_rpc.py);
    * "programs": the test runs the learner's scripts as programs (subprocess), so the learner's code is in processes
      of its own already; the test process is the sealed in-process runner, made non-dumpable;
    * "in-process": the documented fallback for a test that can't work through a proxy (it hands the learner's code a
      coroutine or a code object, patches the standard library for it, uses caplog, `type()` of the learner's objects,
      or makes tens of thousands of calls). Set per criterion with `isolation: in-process`, with a reason in a comment.
    """
    if c.get("isolation") == "in-process":
        return "in-process"
    return "programs" if RUNS_PROGRAMS.search(c.get("tests", "")) else "separate"


def _separated(tmp: Path, private: Path, cwd: Path, learner: list[str], checker: list[str], timeout: float,
               env: dict[str, str], kit_files: dict[str, str], learner_files: dict[str, str],
               checker_env: dict[str, str] | None = None, checker_cwd: Path | None = None,
               ) -> tuple[str, dict[str, Any] | None, str]:
    """The learner's code in a process of its own (`unit_rpc.py serve`, as the run's user) and a trusted checker that
    uses it through proxies, as a second sandbox user (unit tests, notebook checks).

    `private` becomes the checker's own folder, which the learner's code can't read; `kit_files` are written there and
    `learner_files` into the run folder. `learner` and `checker` are the two command lines, where {kit} stands for the
    checker's folder, {token} for this run's random name, {fd} for the process's end of a socket pair that connects
    the two, and {out} for the checker's sealed result file (in the command lines and in `checker_env`, the
    checker's own extra environment variables). The checker reads a one-time secret from stdin and
    writes it into its result. Returns the checker's output, its sealed result (None: it didn't finish honestly) and
    the tail of what the learner's process printed."""
    import secrets
    import socket
    import time as _time

    from .kernel import _kill_group

    if SANDBOX_BROKEN:
        raise SubmissionError("Code execution is disabled on this server: " + SANDBOX_BROKEN)
    learner_uid = _uid_for(tmp)
    checker_uid: int | None = None
    learner_proc: subprocess.Popen[bytes] | None = None
    proc: subprocess.Popen[str] | None = None
    ours, theirs = socket.socketpair()
    log_file = tempfile.TemporaryFile()                   # the learner process's own stdout/stderr (no path to swap)
    try:
        if ISOLATED and learner_uid is not None:
            # the checker runs as a user of its own: the learner's code can't signal or trace it, or read its files
            checker_uid = _lease_uid()
            with _uid_lock:
                _RUN_UIDS[str(private)] = checker_uid
            _make_private(private, checker_uid)
            _make_private(tmp, learner_uid, checker_uid)  # both read the learner's files (and share tmp_path)
        token = secrets.token_hex(8)
        kit = private / ".sf"
        kit.mkdir()
        home = kit / "home"                               # the checker's own HOME and TMPDIR: test runners write the
        (home / ".tmp").mkdir(parents=True)               # tests' transformed source there (Vitest does)
        out, nonce = kit / f".sf_{token}.json", secrets.token_hex(16)

        def fill(text: str, fd: int) -> str:
            return (text.replace("{kit}", str(kit)).replace("{token}", token).replace("{fd}", str(fd))
                    .replace("{out}", str(out)))

        for name, text in kit_files.items():
            (kit / fill(name, -1)).write_text(text, encoding="utf-8")
        for name, text in learner_files.items():
            (tmp / fill(name, -1)).write_text(text, encoding="utf-8")
        learner_proc = subprocess.Popen(
            _sandboxed([fill(a, theirs.fileno()) for a in learner], timeout + 10, learner_uid),
            cwd=cwd, env=env, stdin=subprocess.DEVNULL, stdout=log_file, stderr=log_file,
            pass_fds=(theirs.fileno(),), start_new_session=True)
        started = _time.monotonic()
        proc = subprocess.Popen(
            _sandboxed([fill(a, ours.fileno()) for a in checker], timeout + 15, checker_uid),
            cwd=checker_cwd or cwd,
            env={**env, "HOME": str(home), "TMPDIR": str(home / ".tmp"),
                 **{k: fill(v, ours.fileno()) for k, v in (checker_env or {}).items()}},
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True,
            encoding="utf-8", errors="replace", pass_fds=(ours.fileno(),), start_new_session=True)
        ours.close()
        theirs.close()
        output, _ = proc.communicate(nonce + "\n", timeout=timeout + 25)
        if SANDBOX and proc.returncode in (124, 137) and _time.monotonic() - started >= timeout + 14.5:
            raise subprocess.TimeoutExpired(proc.args, timeout)
        log_file.seek(0, os.SEEK_END)
        log_file.seek(max(0, log_file.tell() - 800))
        tail = log_file.read().decode("utf-8", errors="replace")
        try:
            sealed = json.loads(out.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return output, None, tail
        if not isinstance(sealed, dict) or sealed.pop("nonce", None) != nonce:
            return output, None, tail
        return output, sealed, tail
    finally:
        log_file.close()
        ours.close()
        theirs.close()
        for p, uid in ((proc, checker_uid), (learner_proc, learner_uid)):
            if p is not None and p.poll() is None:
                _kill_group(p.pid, uid)
                try:
                    p.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    pass
        if checker_uid is not None and learner_uid is not None:
            _cleanup(private)                             # stops what the checker left and frees its uid
            _make_private(tmp, learner_uid)


def _source(module) -> str:
    return Path(module.__file__).read_text(encoding="utf-8")


def python_kit() -> dict[str, str]:
    """The checker's own copy of the proxy (unit_rpc.py) and strict == (strict_eq.py)."""
    return {"_sf_unit_rpc.py": _source(unit_rpc), "_sf_strict_eq.py": _source(strict_eq)}


def _separate_pytest(tmp: Path, test_dir: Path, root: Path, args: list[str], timeout: float,
                     ) -> tuple[str, dict[str, Any] | None]:
    """Hidden tests in a checker process, the learner's code in a process of its own (unit_rpc.py). Returns pytest's
    output and the sealed counts (None: the checker didn't finish honestly)."""
    import secrets

    work = tmp / f".sf_work_{secrets.token_hex(8)}"       # the working directory of both processes, and tmp_path
    work.mkdir()
    os.chmod(work, 0o777)
    env = {**_sandbox_env(tmp), "PYTHONPATH": str(root)}
    output, sealed, tail = _separated(
        tmp, test_dir, work, [sys.executable, "-I", str(tmp / ".sf_unit_{token}.py"), "serve", "{fd}", str(root), str(work)],
        [sys.executable, "-I", "{kit}/_sf_unit_rpc.py", "check", "{out}", str(root), "{fd}", str(timeout), "-q", "--no-header",
         "-p", "no:cacheprovider", "-c", "{kit}/pytest.ini", "--rootdir", str(test_dir), "--confcutdir", str(test_dir),
         "--basetemp", str(work / "t"), *args],
        timeout, env, {**python_kit(), "pytest.ini": "[pytest]\n"}, {".sf_unit_{token}.py": _source(unit_rpc)})
    if sealed is None:
        return output, None
    counts: dict[str, Any] = {k: int(sealed.get(k, 0)) for k in ("exit", "passed", "failed", "errors", "skipped", "collected")}
    counts["stopped"] = sealed.get("stopped") if isinstance(sealed.get("stopped"), str) else None
    if counts["stopped"] == unit_rpc.EXITED:              # what the learner's process printed as it went down
        output += "\n" + tail
    return output, counts


def run_unit(root: Path, tmp: Path, c: dict) -> tuple[bool, str]:
    """Run a hidden test file (from the criterion) against the learner's code.

    The test lives OUTSIDE the learner's folder, so their own conftest.py can't interfere. See unit_isolation for
    the process it runs in.
    """
    test_dir = tmp / f"hidden_{c['id']}"
    test_dir.mkdir(parents=True, exist_ok=True)
    name = f"test_{c['id'].replace('-', '_')}.py"
    (test_dir / name).write_text(strict_eq.strict_asserts(c["tests"], name, import_from="_sf_strict"), encoding="utf-8")
    timeout = c.get("timeout", settings.grader_timeout_seconds)
    counts: dict[str, Any] | None
    try:
        if unit_isolation(c) == "separate":
            out, counts = _separate_pytest(tmp, test_dir, root, ["--tb=short", "-x", str(test_dir)], timeout)
        else:
            proc, counts = _sealed_pytest(tmp, test_dir, root, ["--tb=short", "-x", str(test_dir)], timeout, hidden=test_dir)
            out = proc.stdout + proc.stderr
    except subprocess.TimeoutExpired:
        return False, TOO_LONG
    stopped = counts.get("stopped") if counts else None
    if stopped == unit_rpc.TIMEOUT:
        return False, TOO_LONG
    if _all_passed(counts) and not stopped and not counts.get("skipped"):   # a hidden test never skips on its own
        return True, "passed"
    lines = [l for l in out.splitlines() if l.startswith(("E ", ">", "FAILED", "ERROR")) or "Error" in l]
    detail = "\n".join(lines[-25:]) or out[-1500:]
    if stopped and not detail.strip():
        detail = f"The tests could not finish: {stopped}."
    if counts is None and not detail.strip():
        detail = "The tests stopped before they finished — does your code exit the program (sys.exit / os._exit)?"
    return False, detail[-2000:]


def run_mypy(root: Path, tmp: Path, args: list[str]) -> tuple[bool, str]:
    """Type-check the submission with mypy (e.g. --strict solution.py)."""
    try:
        proc = _run(
            [sys.executable, "-m", "mypy", "--no-color-output", "--cache-dir", str(tmp / ".mypy_cache"), *args],
            cwd=root, env=_sandbox_env(tmp), timeout=120,
        )
    except subprocess.TimeoutExpired:
        return False, "mypy timed out"
    if proc.returncode == 0:
        return True, "mypy: no issues"
    return False, (proc.stdout + proc.stderr)[-2000:]


def _link_react_kit(tmp: Path) -> None:
    """Make the preinstalled toolkit resolvable from the run directory (read-only symlink)."""
    if not (settings.react_kit / "node_modules").exists():
        raise SubmissionError("The React toolkit isn't installed on this server (it ships in the Docker image).")
    link = tmp / "node_modules"
    if not link.exists():
        link.symlink_to(settings.react_kit / "node_modules", target_is_directory=True)


VITEST_SETUP = """import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });
"""


# Vitest's results, written by its main process — learner code runs only in the worker processes. The reporter reads a
# one-time secret from stdin before any worker starts and signs the results with it, so a results file that learner
# code writes itself (or none at all) doesn't count.
VITEST_REPORTER = r"""
import fs from 'node:fs';
const OUT = %(out)s;
function tests(tasks, acc = []) {
  for (const t of tasks || []) {
    if (t.type === 'test') acc.push(t);
    else tests(t.tasks, acc);
  }
  return acc;
}
const STATE = { pass: 'passed', fail: 'failed', skip: 'skipped', todo: 'skipped' };
export default class SealedReporter {
  constructor() { this.nonce = fs.readFileSync(0, 'utf8').trim(); }
  onFinished(files = []) {
    const testResults = files.map((f) => ({
      name: f.filepath,
      status: STATE[f.result?.state] || 'failed',
      message: (f.result?.errors || []).map((e) => e.message).join('\n'),
      assertionResults: tests(f.tasks).map((t) => ({
        title: t.name,
        status: STATE[t.result?.state] || 'failed',
        failureMessages: (t.result?.errors || []).map((e) => e.stack || e.message || String(e)),
      })),
    }));
    fs.writeFileSync(OUT, JSON.stringify({ nonce: this.nonce, testResults }));
  }
}
"""


# Vitest suites that need the learner's code in their own process: rendering into jsdom, fake timers, globals or
# modules the test replaces for the learner's code, the learner's own test files (see js_rpc.mjs). They run in one
# process, as before the proxy.
VITEST_ONE_PROCESS = re.compile(
    r"@testing-library|\brender(?:Hook)?\(|\bscreen\.|\bdocument\b|\bwindow\b|\bnavigator\b|localStorage|sessionStorage"
    r"|useFakeTimers|advanceTimers|runAllTimers|runOnlyPendingTimers|setSystemTime|stubGlobal|stubEnv|globalThis"
    r"|\bglobal\.|spyOn|vi\.mock|vi\.doMock|vi\.hoisted|\bfetch\b|\bconsole\.|process\.env|import\.meta"
    r"|@submission/[^'\"]*\.(?:test|spec)\.")                 # the learner's own tests, run inside the suite


def vitest_isolation(c: dict) -> str:
    """Where a Vitest suite judges the learner's code: "separate" (the learner's code in a process of its own, used
    through a proxy: js_rpc.mjs) or "in-process" (`isolation: in-process` in the YAML, or a suite that renders or
    replaces globals, timers or modules for the learner's code — VITEST_ONE_PROCESS)."""
    if c.get("isolation") == "in-process" or VITEST_ONE_PROCESS.search(c.get("tests", "")):
        return "in-process"
    return "separate"


VITEST_SEPARATE_SETUP = """import { afterEach, vi } from 'vitest';
afterEach(() => { vi.restoreAllMocks(); });
"""

# Vite plugin of the separate run: `@submission/<file>` is a stub that imports the file through the proxy. Export
# names come from esbuild's static analysis of the learner's files (nothing of theirs runs in this process).
VITEST_PLUGIN = r"""
import fs from 'node:fs';
import path from 'node:path';
import * as esbuild from 'esbuild';
const EXT = ['', '.ts', '.tsx', '.js', '.jsx', '.mjs'];
export function submission(root, rpc) {
  const find = (rel) => {
    const base = path.resolve(root, rel);
    if (!base.startsWith(path.resolve(root) + path.sep)) return null;
    const stem = base.replace(/\.(m?js|jsx)$/, '');
    for (const candidate of [...EXT.map((e) => base + e), ...EXT.slice(1).map((e) => stem + e),
                             ...EXT.slice(1).map((e) => path.join(base, 'index' + e))]) {
      try { if (fs.statSync(candidate).isFile()) return candidate; } catch {}
    }
    return null;
  };
  return {
    name: 'sf-submission',
    enforce: 'pre',
    resolveId(id) {
      if (!id.startsWith('@submission/')) return null;
      const file = find(id.slice('@submission/'.length));
      return file ? '\0sf-submission:' + file : null;
    },
    async load(id) {
      // the learner's files never load in this process: only through the stub (and the proxy) below
      if (path.resolve(id.split('?')[0]).startsWith(path.resolve(root) + path.sep)) {
        throw new Error('import the files of the submission as @submission/<file>');
      }
      if (!id.startsWith('\0sf-submission:')) return null;
      const file = id.slice('\0sf-submission:'.length);
      const built = await esbuild.build({
        entryPoints: [file], bundle: true, write: false, metafile: true, format: 'esm', platform: 'node',
        packages: 'external', jsx: 'automatic', logLevel: 'silent', loader: { '.js': 'jsx' }, outdir: '/sf-out',
      }).catch(() => null);
      const names = built ? Object.values(built.metafile.outputs).flatMap((o) => o.exports || []) : [];
      const rel = path.relative(root, file);
      const lines = [`import { session } from ${JSON.stringify(rpc)};`,
                     `const __m = session().import(${JSON.stringify(rel)});`];
      const named = [];
      names.forEach((n, i) => {
        if (n === 'default') lines.push('export default __m["default"];');
        else if (/^[A-Za-z_$][\w$]*$/.test(n)) { lines.push(`const __e${i} = __m[${JSON.stringify(n)}];`); named.push(`__e${i} as ${n}`); }
      });
      if (named.length) lines.push(`export { ${named.join(', ')} };`);
      return lines.join('\n');
    },
  };
}
"""


def _vitest_files(criteria: list[dict], vt: Path) -> dict[str, str]:
    files: dict[str, str] = {}
    for i, c in enumerate(criteria):
        name = f"c{i:02d}.test.{c.get('lang', 'jsx')}"
        (vt / name).write_text(c["tests"], encoding="utf-8")
        files[name] = c["id"]
    return files


def _vitest_config(root: Path | None, base: Path, reporter: Path, environment: str, max_forks: int, extra: str = "",
                   plugins: str = "") -> str:
    """root: what `@submission/…` stands for (None: the plugins resolve it)."""
    return (
        "import { defineConfig } from 'vitest/config';\n" + extra +
        "export default defineConfig({\n"
        f"  root: {json.dumps(str(base))},\n"
        f"  cacheDir: {json.dumps(str(base / '.vite'))},\n"
        "  esbuild: { jsx: 'automatic' },\n"
        + (f"  resolve: {{ alias: {{ '@submission': {json.dumps(str(root))} }} }},\n" if root is not None else "") +
        f"  plugins: [{plugins}],\n"
        "  test: {\n"
        f"    environment: {json.dumps(environment)}, globals: true, include: ['vt/**/*.test.{{js,jsx,ts,tsx}}'],\n"
        "    setupFiles: ['vt/setup.js'], testTimeout: 10000, hookTimeout: 10000,\n"
        f"    pool: 'forks', poolOptions: {{ forks: {{ maxForks: {max_forks}, minForks: 1 }} }},\n"
        f"    reporters: [{json.dumps(str(reporter))}],\n"
        "  },\n"
        "});\n")


def _vitest_results(report: Any, files: dict[str, str], detail: str) -> dict[str, tuple[bool, str]]:
    if not isinstance(report, dict):
        return {cid: (False, "The test runner couldn't start or stopped early.\n" + detail) for cid in files.values()}
    out: dict[str, tuple[bool, str]] = {cid: (False, "No test result") for cid in files.values()}
    for tr in report.get("testResults", []):
        cid = files.get(Path(tr.get("name", "")).name)
        if cid is None:
            continue
        asserts = tr.get("assertionResults", [])
        failed = [a for a in asserts if a.get("status") != "passed"]
        if tr.get("status") == "passed" and asserts and not failed:
            out[cid] = (True, "passed")
            continue
        if failed:
            first = failed[0]
            msg = "\n".join(first.get("failureMessages") or [])
            msg = re.sub(r"\x1b\[[0-9;]*m", "", msg)
            lines = [l for l in msg.splitlines()
                     if "node_modules" not in l and "file://" not in l and "/.sf/" not in l and not re.match(r"\s+at ", l)]
            out[cid] = (False, f"✗ {first.get('title', 'test')}: " + "\n".join(lines)[:1500])
        else:
            msg = re.sub(r"\x1b\[[0-9;]*m", "", tr.get("message") or "Your file could not be loaded")
            out[cid] = (False, msg[:1500])
    return out


def _vitest_in_process(root: Path, tmp: Path, criteria: list[dict]) -> dict[str, tuple[bool, str]]:
    """The suites and the learner's code in Vitest's worker processes (the main process writes the sealed results)."""
    import secrets

    vt = tmp / "vt"
    vt.mkdir(exist_ok=True)
    (vt / "setup.js").write_text(VITEST_SETUP, encoding="utf-8")
    files = _vitest_files(criteria, vt)
    result_file = tmp / f".vt_{secrets.token_hex(8)}.json"
    nonce = secrets.token_hex(16)
    reporter = tmp / ".sf_reporter.mjs"
    reporter.write_text(VITEST_REPORTER % {"out": json.dumps(str(result_file))}, encoding="utf-8")
    (tmp / "vitest.config.mjs").write_text(_vitest_config(root, tmp, reporter, "jsdom", 2), encoding="utf-8")
    vitest = settings.react_kit / "node_modules" / "vitest" / "vitest.mjs"
    try:
        proc = _run(
            ["node", str(vitest), "run", "--config", str(tmp / "vitest.config.mjs")],
            cwd=tmp, env={**_node_env(tmp), "CI": "1", "NODE_ENV": "test"}, input=nonce + "\n", timeout=180,
        )
    except subprocess.TimeoutExpired:
        return {cid: (False, "The tests timed out — infinite loop or a promise that never resolves?") for cid in files.values()}
    try:
        report = json.loads(result_file.read_text())
    except (OSError, ValueError):
        report = None
    if not isinstance(report, dict) or report.get("nonce") != nonce:
        report = None
    return _vitest_results(report, files, (proc.stderr or proc.stdout)[-1500:])


def _vitest_separate(root: Path, tmp: Path, criteria: list[dict], timeout: float = 180) -> dict[str, tuple[bool, str]]:
    """The suites in a Vitest run of their own as a second sandbox user, the learner's code in a Node process of its
    own that they use through a proxy (js_rpc.mjs). Vitest's main process writes the sealed results."""
    import secrets
    import time as _time

    private = tmp / f".sf_vt_{secrets.token_hex(8)}"
    private.mkdir()
    vt = private / "vt"
    vt.mkdir()
    (vt / "setup.js").write_text(VITEST_SEPARATE_SETUP, encoding="utf-8")
    files = _vitest_files(criteria, vt)
    kit = private / ".sf"
    kit_node = settings.react_kit / "node_modules"
    config = _vitest_config(
        None, private, kit / "reporter.mjs", "node", 1,
        extra=f"import {{ submission }} from {json.dumps(str(kit / 'plugin.mjs'))};\n",
        plugins=f"submission({json.dumps(str(root))}, {json.dumps(str(kit / 'js_rpc.mjs'))})")
    socket_path = tmp / ".sf_js_{token}.sock"
    rpc_source = (Path(__file__).parent / "js_rpc.mjs").read_text(encoding="utf-8")
    deadline = int((_time.time() + timeout - 5) * 1000)
    try:
        output, sealed, tail = _separated(
            tmp, private, tmp,
            ["node", "--enable-source-maps", str(tmp / ".sf_js_{token}.mjs"), "serve", str(socket_path), str(root)],
            ["node", str(kit_node / "vitest" / "vitest.mjs"), "run", "--config", "{kit}/vitest.config.mjs"],
            timeout, {**_node_env(tmp), "CI": "1", "NODE_ENV": "test"},
            {"js_rpc.mjs": rpc_source, "plugin.mjs": VITEST_PLUGIN, "vitest.config.mjs": config,
             "reporter.mjs": VITEST_REPORTER % {"out": "process.env.SF_OUT"}},
            {".sf_js_{token}.mjs": rpc_source},
            checker_env={"SF_OUT": "{out}", "SF_JS_SOCKET": str(socket_path), "SF_JS_DEADLINE": str(deadline)},
            checker_cwd=private)
    except subprocess.TimeoutExpired:
        return {cid: (False, "The tests timed out — infinite loop or a promise that never resolves?") for cid in files.values()}
    detail = output[-1500:]
    if sealed is None and tail.strip():
        detail += "\n" + tail[-500:]
    return _vitest_results(sealed, files, detail)


def run_vitest(root: Path, tmp: Path, criteria: list[dict]) -> dict[str, tuple[bool, str]]:
    """Run the vitest criteria: those that can judge the learner's code from a process of their own in one Vitest run,
    the rest (see vitest_isolation) in another; returns {criterion id: (passed, message)}."""
    _link_react_kit(tmp)
    separate = [c for c in criteria if vitest_isolation(c) == "separate"]
    together = [c for c in criteria if vitest_isolation(c) != "separate"]
    out: dict[str, tuple[bool, str]] = {}
    if together:
        out.update(_vitest_in_process(root, tmp, together))
    if separate:
        out.update(_vitest_separate(root, tmp, separate))
    return out


def run_tsc(root: Path, tmp: Path, c: dict) -> tuple[bool, str]:
    """Strict TypeScript check of the submission (no emit)."""
    _link_react_kit(tmp)
    include = [str(root / f) for f in c.get("files", [])] or [str(root / "**" / "*.ts"), str(root / "**" / "*.tsx")]
    if c.get("tests"):  # hidden type-level tests, e.g. `// @ts-expect-error` lines that must stay errors
        (tmp / "typetests").mkdir(exist_ok=True)
        (tmp / "typetests" / "check.tsx").write_text(c["tests"], encoding="utf-8")
        include.append(str(tmp / "typetests" / "check.tsx"))
    (tmp / "tsconfig.json").write_text(json.dumps({
        "compilerOptions": {
            "target": "ES2022", "lib": ["ES2022", "DOM", "DOM.Iterable"], "module": "ESNext",
            "moduleResolution": "Bundler", "jsx": "react-jsx", "strict": True, "noEmit": True,
            "skipLibCheck": True, "noUncheckedIndexedAccess": True, "noImplicitOverride": True,
            "allowImportingTsExtensions": True, "isolatedModules": True,
            "typeRoots": [str(settings.react_kit / "node_modules" / "@types")],
            "baseUrl": str(tmp), "paths": {"@submission/*": [str(root) + "/*"]},
        },
        "include": include,
    }), encoding="utf-8")
    tsc = settings.react_kit / "node_modules" / "typescript" / "bin" / "tsc"
    try:
        proc = _run(["node", str(tsc), "-p", str(tmp / "tsconfig.json"), "--pretty", "false"],
                    cwd=tmp, env=_sandbox_env(tmp), timeout=120)
    except subprocess.TimeoutExpired:
        return False, "TypeScript check timed out"
    if proc.returncode == 0:
        return True, "tsc --strict: no errors"
    out = (proc.stdout + proc.stderr).replace(str(root) + "/", "").replace(str(tmp) + "/typetests/", "[hidden type test] ")
    return False, out[-2000:]


# A React project's preview: its default export, or — when the file only has named exports (components.jsx…) — every
# exported component, one under the other, each with its name and its own error boundary (one that needs props it
# isn't given shows its error without hiding the rest).
REACT_GALLERY_ENTRY = """import * as React from 'react';
import { createRoot } from 'react-dom/client';
import * as Mod from '__APP__';
__ROUTER_IMPORT__
const h = React.createElement;
// A component that needs a router (useLocation, <Link>…) is shown again inside an in-memory one.
class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { error: null, routed: false }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) {
    if (Router && !this.state.routed && /<Router>|Router context|useHref|useNavigate|useLocation/.test(String(error && error.message))) {
      this.setState({ error: null, routed: true }); return;
    }
    console.error(String(error && error.stack || error));
  }
  render() {
    if (this.state.error) return h('pre', { className: '__sf_err' }, String(this.state.error.message || this.state.error));
    return this.state.routed ? h(Router, null, this.props.children) : this.props.children;
  }
}
const isClass = (v) => /^class[\\s{]/.test(Function.prototype.toString.call(v));
const isComponent = (name, v) => /^[A-Z]/.test(name) && (
  (typeof v === 'function' && (!isClass(v) || (v.prototype && v.prototype.isReactComponent)))
  || (v && typeof v === 'object' && v.$$typeof && !('Provider' in v) && !('_context' in v)));
const root = createRoot(document.getElementById('root'));
if (isComponent('Default', Mod.default)) {
  root.render(h(Boundary, null, h(Mod.default)));
} else {
  const all = Object.entries(Mod).filter(([k, v]) => k !== 'default' && isComponent(k, v));
  root.render(all.length
    ? h('div', { className: '__sf_gallery' },
        h('p', { className: '__sf_note' }, 'Your file has no default export, so each exported component is shown on its own, with no props. '
          + 'One that needs props or a provider shows the error React gives. To preview your whole app, add: export default function App() { … }'),
        all.map(([name, C]) => h('section', { key: name, className: '__sf_item' },
          h('div', { className: '__sf_name' }, '<' + name + ' />'), h(Boundary, null, h(C)))))
    : h('pre', { className: '__sf_err' }, 'Nothing to show: export a component, e.g.\\nexport default function App() { ... }'));
}
"""
GALLERY_CSS = (".__sf_gallery{display:grid;gap:18px}.__sf_item{border:1px dashed #8886;border-radius:10px;padding:12px}"
               ".__sf_name{font:600 12px ui-monospace,monospace;opacity:.65;margin-bottom:8px}"
               ".__sf_note{margin:0;font-size:13px;opacity:.7}")


def compile_react_project(entrypoint: str, files: dict[str, str]) -> dict[str, Any]:
    """Bundle a React project's files for a browser preview: every file written at its own path, the entry file's
    default export (or all its exported components) rendered. Same sandboxed esbuild as compile_react."""
    tmp = _new_tmp("rxp_")
    try:
        _link_react_kit(tmp)
        for rel, content in files.items():
            if rel.split("/")[0] in ("node_modules", "__sf_entry.jsx", "out.js", "out.css"):
                continue
            (tmp / rel).parent.mkdir(parents=True, exist_ok=True)
            (tmp / rel).write_text(content, encoding="utf-8")
        routed = any("react-router" in c for c in files.values())       # only then is a router bundled
        entry = REACT_GALLERY_ENTRY.replace("__APP__", f"./{entrypoint}").replace(
            "__ROUTER_IMPORT__", "import { MemoryRouter as Router } from 'react-router-dom';" if routed else "const Router = null;")
        (tmp / "__sf_entry.jsx").write_text(entry, encoding="utf-8")
        return _esbuild(tmp, "__sf_entry.jsx", extra_css=GALLERY_CSS)
    finally:
        _cleanup(tmp)


def _esbuild(tmp: Path, entry: str, extra_css: str = "") -> dict[str, Any]:
    esbuild = settings.react_kit / "node_modules" / "esbuild" / "bin" / "esbuild"
    try:
        proc = _run(
            [str(esbuild), str(tmp / entry), "--bundle", "--format=iife", "--jsx=automatic",
             "--minify", "--target=es2020", "--loader:.js=jsx", "--loader:.md=text", "--loader:.txt=text", "--log-level=error", "--charset=utf8",
             "--define:process.env.NODE_ENV=\"development\"", f"--outfile={tmp / 'out.js'}"],
            cwd=tmp, env=_sandbox_env(tmp), timeout=30,
        )
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "Compilation timed out"}
    if proc.returncode != 0 or not (tmp / "out.js").exists():
        err = re.sub(r"\x1b\[[0-9;]*m", "", proc.stderr or proc.stdout).replace(str(tmp) + "/", "")
        return {"ok": False, "error": err.strip()[-3000:] or "Compilation failed"}
    css = tmp / "out.css"
    return {"ok": True, "js": (tmp / "out.js").read_text(encoding="utf-8"),
            "css": extra_css + (css.read_text(encoding="utf-8") if css.is_file() else "")}


def compile_react(code: str, lang: str = "jsx", files: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Bundle a lesson snippet (which must `export default` a component) into one browser script.

    `files` are the Playground's other files (components/Button.jsx, utils.js, styles.css…), written next to App.jsx
    so it can import them; CSS they import comes back as `css`. Compilation runs esbuild in the sandbox; nothing from
    the snippet executes on the server. Returns {"ok": True, "js": ..., "css": ...} or {"ok": False, "error": ...}.
    """
    tmp = _new_tmp("rx_")
    try:
        _link_react_kit(tmp)
        (tmp / f"App.{lang}").write_text(code, encoding="utf-8")
        write_project_files(tmp, files, pattern=REACT_FILE, reserved=REACT_RESERVED)
        (tmp / "entry.jsx").write_text(REACT_ENTRY.replace("__APP__", f"./App.{lang}"), encoding="utf-8")
        return _esbuild(tmp, "entry.jsx")
    finally:
        _cleanup(tmp)


REACT_ENTRY = """import * as React from 'react';
import { createRoot } from 'react-dom/client';
import * as Mod from '__APP__';

class Boundary extends React.Component {
  constructor(p) { super(p); this.state = { error: null }; }
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error(String(error && error.stack || error)); }
  render() {
    if (this.state.error) return React.createElement('pre', { className: '__sf_err' }, String(this.state.error.message || this.state.error));
    return this.props.children;
  }
}
const App = Mod.default;
const root = createRoot(document.getElementById('root'));
if (typeof App !== 'function') {
  root.render(React.createElement('pre', { className: '__sf_err' }, 'Your code must `export default` a component, e.g.\\nexport default function App() { ... }'));
} else {
  root.render(React.createElement(Boundary, null, React.createElement(App)));
}
"""


# The Playground's extra files (main.py + utils.py, mypkg/helpers.py…): written next to the main file, folders and
# all, so imports between them work (`from mypkg.helpers import add`, `import { add } from './lib/math.js'`).
# A path is up to 3 folders deep; every part is a plain name (no dots in folders, so no `..` or hidden files).
PROJECT_FILE = re.compile(r"^(?:[A-Za-z_][A-Za-z0-9_\-]{0,40}/){0,3}[A-Za-z_][A-Za-z0-9_\-]{0,40}\.(py|mjs|js|ts|sh|json|txt|csv|md)$")
RESERVED_FILES = {"main.py", "main.mjs", "main.ts", "main.sh", "out.mjs", "tsconfig.json", "package.json", "dom.mjs",
                  "page.in.html", "page.html", "node_modules"}
RESERVED_FOLDERS = {"node_modules", "__pycache__"}
MAX_PROJECT_FILES = 20
# the React tab's files: components, helpers, styles and data next to App.jsx / App.tsx
REACT_FILE = re.compile(r"^(?:[A-Za-z_][A-Za-z0-9_\-]{0,40}/){0,3}[A-Za-z_][A-Za-z0-9_\-]{0,40}\.(jsx|tsx|js|ts|css|json|md|txt)$")
REACT_RESERVED = {"App.jsx", "App.tsx", "entry.jsx", "out.js", "out.css", "package.json", "node_modules"}


class ProjectFileError(ValueError):
    """An extra file with a name we won't write (path tricks, the runner's own files…)."""


def write_project_files(dest: Path, files: list[dict[str, str]] | None, pattern: re.Pattern[str] = PROJECT_FILE,
                        reserved: set[str] = RESERVED_FILES) -> int:
    """Write the extra files into `dest` and return how many there were."""
    files = files or []
    if len(files) > MAX_PROJECT_FILES:
        raise ProjectFileError(f"At most {MAX_PROJECT_FILES} extra files.")
    for f in files:
        name = str(f.get("name", ""))
        if (not pattern.match(name) or len(name) > 160 or name in reserved
                or any(part in RESERVED_FOLDERS for part in name.split("/")[:-1])):
            raise ProjectFileError(f"“{name}” can't be used as a file name here.")
        target = dest / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(str(f.get("content", "")), encoding="utf-8")
    return len(files)


def run_python(code: str, stdin: str = "", files: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Execute a lesson snippet (and the Playground's extra files) in a throwaway sandbox process."""
    import time as _time

    tmp = _new_tmp("py_")
    try:
        (tmp / "main.py").write_text(code, encoding="utf-8")
        extra = write_project_files(tmp, files)
        # -I also leaves the script's folder off sys.path; with extra files `import utils` must find utils.py there
        flags = ["-E", "-s"] if extra else ["-I"]
        cmd = [sys.executable, *flags, "main.py"]
        mongo = uses_mongo(code, *(f["content"] for f in files or []))
        started = _time.perf_counter()
        try:
            with mongo_slot(mongo):
                proc = _run(with_mongo(tmp, cmd) if mongo else cmd, cwd=tmp, env=_sandbox_env(tmp), input=stdin,
                            timeout=10 + (MONGO_EXTRA_SECONDS if mongo else 0))
            out, err, code_ = proc.stdout, proc.stderr, proc.returncode
        except subprocess.TimeoutExpired as exc:
            out = (exc.stdout or b"").decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            err, code_ = f"⏱️ Stopped after {30 if mongo else 10} seconds (infinite loop?)", -1
        if mongo and code_ and "MONGODB_URI" not in code and not extra:
            err += '\nHere, MongoDB\'s address is in os.environ["MONGODB_URI"]: MongoClient(os.environ["MONGODB_URI"])'
        for prefix in sorted({str(tmp.resolve()), str(tmp)}, key=len, reverse=True):   # File "main.py", not the sandbox path
            err = err.replace(prefix + "/", "")
        return {
            "stdout": out[-20000:],
            "stderr": err[-8000:],
            "exit_code": code_,
            "duration_ms": round((_time.perf_counter() - started) * 1000),
        }
    finally:
        _cleanup(tmp)


TRACER = (Path(__file__).parent / "tracer_runtime.py").read_text(encoding="utf-8")
TRACE_MAX_STEPS = 400
TRACE_MAX_BYTES = 4_000_000


def trace_python(code: str, stdin: str = "", files: list[dict[str, str]] | None = None, setup: str = "",
                 sample_data: bool = False) -> dict[str, Any]:
    """Run a short program line by line for the step-through visualizer: each step's stack, variables and objects.
    `files` are the Playground's other files (stepped into too); `setup` runs first, untraced (earlier notebook cells)."""
    import secrets

    tmp = _new_tmp("tr_")
    try:
        (tmp / "main.py").write_text(code, encoding="utf-8")
        write_project_files(tmp, files)
        (tmp / ".tracer.py").write_text(TRACER, encoding="utf-8")
        if setup.strip():
            (tmp / ".setup.py").write_text(setup, encoding="utf-8")
        if sample_data:                                   # notebooks read data/*.csv
            copy_tree(SAMPLE_DATA, tmp / "data")
        env = _sandbox_env(tmp)
        env["MPLBACKEND"] = "Agg"                         # plots don't open windows
        marker = "\x1e" + secrets.token_hex(12) + "\x1f"
        try:
            cmd = [sys.executable, "-I", ".tracer.py", marker, str(TRACE_MAX_STEPS)]
            mongo = uses_mongo(code, setup, *(f["content"] for f in files or []))
            with mongo_slot(mongo):
                proc = _run(with_mongo(tmp, cmd) if mongo else cmd, cwd=tmp, env=env, input=stdin,
                            timeout=10 + (MONGO_EXTRA_SECONDS if mongo else 0))
            text, err = proc.stdout, proc.stderr
        except subprocess.TimeoutExpired:
            return {"steps": [], "stdout": "", "error": "⏱️ Stopped: the program took too long (infinite loop?)", "stopped": None, "entry": "main.py"}
        return _trace_result(text, err, marker, "main.py")
    finally:
        _cleanup(tmp)


TRACER_JS = (Path(__file__).parent / "tracer_js.mjs").read_text(encoding="utf-8")


def _trace_result(text: str, err: str, marker: str, entry: str) -> dict[str, Any]:
    """The tracer's JSON line (after the marker) as the visualizer's response."""
    i = text.rfind(marker)
    if i < 0 or len(text) - i > TRACE_MAX_BYTES:
        tail = (err or "").strip().splitlines()[-1:] or ["The program ended before the visualizer could finish."]
        return {"steps": [], "stdout": "", "error": tail[0][:500], "stopped": None, "entry": entry}
    try:
        data = json.loads(text[i + len(marker):].split("\n")[0])      # not splitlines(): U+2028 in a string isn't a line end
    except (ValueError, IndexError):
        return {"steps": [], "stdout": "", "error": "The visualizer couldn't read the program's steps.", "stopped": None, "entry": entry}
    return {
        "steps": data.get("steps", [])[:TRACE_MAX_STEPS],
        "stdout": str(data.get("stdout", ""))[-20000:],
        "error": data.get("error"),
        "stopped": data.get("stopped"),
        "entry": entry,
    }


def trace_javascript(code: str, stdin: str = "", files: list[dict[str, str]] | None = None,
                     typescript: bool = False) -> dict[str, Any]:
    """The step-through visualizer for JavaScript (main.mjs) and TypeScript (main.ts, types stripped by esbuild with a
    source map back to the .ts lines): every statement's stack, variables and objects, stepping into the other files."""
    import secrets

    main = "main.ts" if typescript else "main.mjs"
    tmp = _new_tmp("tj_")
    try:
        (tmp / main).write_text(code, encoding="utf-8")
        extra = write_project_files(tmp, files)
        (tmp / ".tracer.mjs").write_text(TRACER_JS, encoding="utf-8")
        env = _node_env(tmp)
        source_map = ""
        if typescript:
            _link_react_kit(tmp)
            esbuild = settings.react_kit / "node_modules" / "esbuild" / "bin" / "esbuild"
            bundle = ["--bundle", "--platform=node", "--packages=external"] if extra else ["--platform=neutral"]
            build = _run([str(esbuild), "main.ts", "--format=esm", *bundle, "--target=es2022", "--sourcemap",
                          "--log-level=error", "--outfile=out.mjs"], cwd=tmp, env=env, timeout=30)
            if build.returncode != 0 or not (tmp / "out.mjs").exists():
                err = re.sub(r"\x1b\[[0-9;]*m", "", build.stderr or build.stdout).replace(str(tmp) + "/", "")
                return {"steps": [], "stdout": "", "error": err.strip()[:500] or "Syntax error", "stopped": None, "entry": main}
            entry, source_map = "out.mjs", "out.mjs.map"
        else:
            if extra:
                (tmp / "package.json").write_text('{"type": "module"}', encoding="utf-8")
            entry = "main.mjs"
        program = (tmp / entry).read_text(encoding="utf-8")
        (tmp / entry).write_text("debugger;" + program, encoding="utf-8")      # the first stop; line numbers unchanged
        marker = "\x1e" + secrets.token_hex(12) + "\x1f"
        try:
            proc = _run(["node", ".tracer.mjs", marker, str(TRACE_MAX_STEPS), entry, main, source_map], cwd=tmp, env=env,
                        input=stdin, timeout=10)
        except subprocess.TimeoutExpired:
            return {"steps": [], "stdout": "", "error": "⏱️ Stopped after 10 seconds (infinite loop?)", "stopped": None, "entry": main}
        return _trace_result(proc.stdout, proc.stderr, marker, main)
    finally:
        _cleanup(tmp)


TRACER_SH = (Path(__file__).parent / "tracer_sh.sh").read_text(encoding="utf-8")
_DECLARE = re.compile(r"declare -(\S+) ([A-Za-z_][A-Za-z0-9_]*)(?:=(.*))?\Z", re.DOTALL)
_SH_PAIR = re.compile(r'\[((?:[^\]\\]|\\.)*)\]=("(?:[^"\\]|\\.)*"|\$\'(?:[^\'\\]|\\.)*\'|\S*)')


def _sh_unquote(text: str) -> str:
    """A value as `declare -p` prints it ("…" or $'…') back to the string."""
    if text.startswith('"') and text.endswith('"') and len(text) >= 2:
        return re.sub(r'\\([\\"$`])', r"\1", text[1:-1])
    if text.startswith("$'") and text.endswith("'"):
        try:
            return text[2:-1].encode("latin-1", "backslashreplace").decode("unicode_escape")
        except UnicodeDecodeError:
            return text[2:-1]
    return text


def _sh_short(s: str) -> str:
    return s if len(s) <= 80 else s[:79] + "…"


def _sh_steps(trace: str, out: str, main_path: str, work: str, numbers: dict[str, int]) -> tuple[list[dict[str, Any]], bool]:
    """The DEBUG trap's records (see tracer_sh.sh) as visualizer steps; True if it stopped at the step limit."""
    def own(src: str) -> str | None:
        if src == main_path:
            return "main.sh"
        if src.startswith(work + "/"):
            return src[len(work) + 1:]
        return None if src.startswith("/") or ".." in src or not src.endswith(".sh") else src

    steps: list[dict[str, Any]] = []
    stopped = False
    for block in trace.split("@@")[1:]:
        if block.startswith("STOP"):
            stopped = True
            continue
        if not block.startswith("STEP\x1f"):
            continue
        head, _, rest = block.partition("\n")
        parts = head.split("\x1f")
        if len(parts) < 6:
            continue
        line, funcs, sources, linenos, size = int(parts[1] or 0), parts[2].split(), parts[3].split(), parts[4].split(), parts[5]
        heap: dict[str, Any] = {}
        variables: list[list[Any]] = []
        for decl in re.split(r"\n(?=declare -)", rest.rstrip("\n")):
            m = _DECLARE.match(decl.strip("\n"))
            if not m or m[3] is None:
                continue
            flags, name, value = m[1], m[2], m[3]
            if "a" in flags or "A" in flags:
                oid = numbers.setdefault(name, len(numbers) + 1)
                pairs = [(_sh_unquote(k) if "A" in flags else k, _sh_unquote(v)) for k, v in _SH_PAIR.findall(value)]
                if "A" in flags:
                    heap[str(oid)] = {"type": "associative array", "pairs": [[{"p": _sh_short(k), "s": 0}, {"p": _sh_short(json.dumps(v)), "s": 1}] for k, v in pairs[:40]], "more": max(0, len(pairs) - 40)}
                else:
                    heap[str(oid)] = {"type": "array", "items": [{"p": _sh_short(json.dumps(v)), "s": 1} for _, v in pairs[:40]], "more": max(0, len(pairs) - 40)}
                variables.append([name, {"r": oid}])
            elif "i" in flags:
                variables.append([name, {"p": _sh_unquote(value)}])
            else:
                variables.append([name, {"p": _sh_short(json.dumps(_sh_unquote(value))), "s": 1}])
        # the stack: FUNCNAME ends with "main" (the tracer) and has "source" for each sourced file
        frames: list[dict[str, Any]] = []
        if funcs and funcs[-1] == "main":
            funcs = funcs[:-1]
        top_file = own(sources[0]) if sources else "main.sh"
        for i, fn in enumerate(funcs):
            if fn == "source":
                continue
            at = line if i == 0 else int(linenos[i - 1]) if i - 1 < len(linenos) and linenos[i - 1].isdigit() else line
            file = own(sources[i]) if i < len(sources) else top_file
            frames.append({"name": fn, "file": file or "main.sh", "line": at})
        frames.reverse()
        call_line = line
        if funcs:
            m_idx = len(funcs) - 1                     # the last "source": the main script's current line
            call_line = int(linenos[m_idx - 1]) if m_idx >= 1 and m_idx - 1 < len(linenos) and linenos[m_idx - 1].isdigit() else line
        frames.insert(0, {"name": "Global frame", "file": "main.sh", "line": call_line})
        for f in frames:
            f["vars"] = []
        frames[-1]["vars"] = variables
        if len(frames) > 1:
            frames[0]["note"] = "Bash variables are global unless declared local: they're all shown in the running function."
        steps.append({"event": "line", "line": line, "file": top_file or "main.sh", "frames": frames, "heap": heap,
                      "out": len(out.encode("utf-8")[: int(size)].decode("utf-8", "ignore")) if size.isdigit() else 0})
    return steps, stopped


def trace_shell(code: str, stdin: str = "", files: list[dict[str, str]] | None = None, practice: bool = False) -> dict[str, Any]:
    """The step-through visualizer for Bash: every command's line, the function stack, the variables and arrays."""
    tmp = _new_tmp("tsh_")
    try:
        work = tmp / "playground"
        work.mkdir()
        if practice:
            copy_tree(PRACTICE_FILES, work)
        write_project_files(work, files)
        (tmp / "main.sh").write_text(code, encoding="utf-8")
        (tmp / ".tracer.sh").write_text(TRACER_SH, encoding="utf-8")
        trace, out_file = tmp / ".viz.trace", tmp / ".viz.out"
        env = {**_sandbox_env(tmp), "USER": "learner", "SHELL": "/bin/bash", "TERM": "dumb", "TZ": "UTC"}
        timed_out = False
        try:
            _run(["bash", str(tmp / ".tracer.sh"), str(TRACE_MAX_STEPS), str(tmp / "main.sh"), str(trace), str(out_file), str(work)],
                 cwd=work, env=env, input=stdin, timeout=10)
        except subprocess.TimeoutExpired:
            timed_out = True
        text = trace.read_text(encoding="utf-8", errors="replace")[:TRACE_MAX_BYTES] if trace.is_file() else ""
        out = out_file.read_text(encoding="utf-8", errors="replace") if out_file.is_file() else ""
        numbers: dict[str, int] = {}
        steps, stopped = _sh_steps(text, out, str(tmp / "main.sh"), str(work), numbers)
        end = re.search(r"@@END\x1f(\d+)", text)
        error = None
        if timed_out:
            error = "⏱️ Stopped after 10 seconds (infinite loop or waiting for input?)"
        elif end and end[1] != "0" and not stopped:
            error = f"The script ended with exit code {end[1]}."
        return {"steps": steps[:TRACE_MAX_STEPS], "stdout": out[-20000:], "error": error, "entry": "main.sh",
                "stopped": f"Stopped after {TRACE_MAX_STEPS} steps — the visualizer is for short scripts." if stopped else None}
    finally:
        _cleanup(tmp)


_TSC_LINE = re.compile(r"^([\w\-./]+\.ts)\((\d+),(\d+)\): error (TS\d+): (.*)$")


def run_typescript(code: str, stdin: str = "", files: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Type-check a lesson snippet with `tsc --strict`, then strip types (esbuild) and run it with Node.

    Like the real compiler, type errors don't stop the code from running — the learner sees both the
    diagnostics and the console output. Everything runs in the sandbox.
    """
    import time as _time

    tmp = _new_tmp("ts_")
    try:
        _link_react_kit(tmp)
        (tmp / "main.ts").write_text(code, encoding="utf-8")
        extra = write_project_files(tmp, files)
        (tmp / "tsconfig.json").write_text(json.dumps({
            "compilerOptions": {
                "target": "ES2023", "lib": ["ES2023", "DOM"], "module": "ESNext", "moduleResolution": "Bundler",
                "strict": True, "noEmit": True, "skipLibCheck": True, "noUncheckedIndexedAccess": True,
                "noImplicitOverride": True, "moduleDetection": "force", "types": [],
            },
            "files": ["main.ts"],
        }), encoding="utf-8")
        started = _time.perf_counter()
        tsc = settings.react_kit / "node_modules" / "typescript" / "bin" / "tsc"
        errors: list[dict[str, Any]] = []
        try:
            proc = _run(["node", str(tsc), "-p", "tsconfig.json", "--pretty", "false"], cwd=tmp, env=_sandbox_env(tmp), timeout=30)
            for line in (proc.stdout + proc.stderr).splitlines():
                m = _TSC_LINE.match(line.strip())
                if m:
                    errors.append({"file": m[1], "line": int(m[2]), "col": int(m[3]), "code": m[4], "message": m[5]})
                elif errors and line.startswith(" "):
                    errors[-1]["message"] += "\n" + line.strip()
        except subprocess.TimeoutExpired:
            errors.append({"line": 0, "col": 0, "code": "timeout", "message": "Type check timed out"})
        typecheck_ms = round((_time.perf_counter() - started) * 1000)

        esbuild = settings.react_kit / "node_modules" / "esbuild" / "bin" / "esbuild"
        # with extra files, bundle them into one module (npm packages and node: built-ins stay imports)
        bundle = ["--bundle", "--platform=node", "--packages=external"] if extra else ["--platform=neutral"]
        build = _run([str(esbuild), "main.ts", "--format=esm", *bundle, "--target=es2022",
                      "--log-level=error", "--outfile=out.mjs"], cwd=tmp, env=_sandbox_env(tmp), timeout=30)
        if build.returncode != 0 or not (tmp / "out.mjs").exists():
            err = re.sub(r"\x1b\[[0-9;]*m", "", build.stderr or build.stdout).replace(str(tmp) + "/", "")
            return {"stdout": "", "stderr": err.strip()[-4000:] or "Syntax error", "exit_code": 1, "type_errors": errors,
                    "typecheck_ms": typecheck_ms, "duration_ms": round((_time.perf_counter() - started) * 1000)}
        try:
            run = _run(["node", "out.mjs"], cwd=tmp, env=_node_env(tmp), input=stdin, timeout=10)
            out, err, code_ = run.stdout, run.stderr, run.returncode
        except subprocess.TimeoutExpired as exc:
            out = (exc.stdout or b"").decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            err, code_ = "⏱️ Stopped after 10 seconds (infinite loop?)", -1
        err = err.replace(str(tmp) + "/", "").replace("file://", "")
        return {"stdout": out[-20000:], "stderr": err[-8000:], "exit_code": code_, "type_errors": errors,
                "typecheck_ms": typecheck_ms, "duration_ms": round((_time.perf_counter() - started) * 1000)}
    finally:
        _cleanup(tmp)


# A page for DOM lessons: jsdom builds `document` from the lesson's HTML, the snippet runs against it, and the page as
# it looks afterwards is written to page.html (shown under the output, rendered without scripts).
JS_DOM_ENTRY = """import { readFileSync, writeFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
const dom = new JSDOM(readFileSync('page.in.html', 'utf8'), { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
for (const name of ['window', 'document', 'navigator', 'location', 'localStorage', 'sessionStorage', 'history',
  'requestAnimationFrame', 'cancelAnimationFrame', 'getComputedStyle', 'alert']) {
  Object.defineProperty(globalThis, name, { value: name === 'window' ? w : name === 'alert' ? ((m) => console.log('[alert]', m)) : w[name], configurable: true, writable: true });
}
for (const name of Object.getOwnPropertyNames(w)) {
  if (/^(HTML|SVG)?[A-Z]\\w*(Element|Event|List|Collection|Fragment|Observer|Range|Selection)$|^(Node|Event|EventTarget|CustomEvent|DOMParser|FormData|Text|Comment|Document|NamedNodeMap)$/.test(name) && name !== 'PerformanceObserver') {
    globalThis[name] = w[name];
  }
}
const save = () => { try { writeFileSync('page.html', w.document.body ? w.document.body.innerHTML : ''); } catch {} };
process.on('exit', save);
try { await import('./main.mjs'); } finally { await new Promise((r) => setTimeout(r, 30)); save(); }
"""


def run_javascript(code: str, stdin: str = "", html: str | None = None, files: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Run a JavaScript snippet with Node.js (as an ES module, so `import` and top-level `await` work) in the sandbox.

    With `html`, the snippet runs against that page (jsdom: `document`, events, localStorage…) and the result includes
    `page` — the body's HTML after the script ran."""
    import time as _time

    tmp = _new_tmp("js_")
    try:
        (tmp / "main.mjs").write_text(code, encoding="utf-8")
        if write_project_files(tmp, files):
            (tmp / "package.json").write_text('{"type": "module"}', encoding="utf-8")   # utils.js is an ES module too
        entry = "main.mjs"
        if html is not None:
            _link_react_kit(tmp)
            (tmp / "page.in.html").write_text(html, encoding="utf-8")
            (tmp / "dom.mjs").write_text(JS_DOM_ENTRY, encoding="utf-8")
            entry = "dom.mjs"
        started = _time.perf_counter()
        try:
            proc = _run(["node", entry], cwd=tmp, env=_node_env(tmp), input=stdin, timeout=10)
            out, err, code_ = proc.stdout, proc.stderr, proc.returncode
        except subprocess.TimeoutExpired as exc:
            out = (exc.stdout or b"").decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            err, code_ = "⏱️ Stopped after 10 seconds (infinite loop?)", -1
        for prefix in sorted({str(tmp.resolve()), str(tmp)}, key=len, reverse=True):   # macOS: /tmp → /private/tmp
            err = err.replace("file://" + prefix + "/", "").replace(prefix + "/", "")
        if html is not None:   # keep the learner's own frames, not the jsdom wrapper's
            err = "\n".join(ln for ln in err.splitlines() if "dom.mjs" not in ln and "node_modules/jsdom" not in ln)
        result = {
            "stdout": out[-20000:],
            "stderr": err[-8000:],
            "exit_code": code_,
            "duration_ms": round((_time.perf_counter() - started) * 1000),
        }
        if html is not None:
            page = tmp / "page.html"
            result["page"] = page.read_text(encoding="utf-8", errors="replace")[:100_000] if page.is_file() else None
        return result
    finally:
        _cleanup(tmp)


def run_shell(code: str, stdin: str = "", practice: bool = False, files: list[dict[str, str]] | None = None) -> dict[str, Any]:
    """Execute a shell snippet with bash in a throwaway directory (the Playground starts it in a copy of the
    practice file tree; lesson snippets start in an empty directory)."""
    import time as _time

    tmp = _new_tmp("sh_")
    try:
        work = tmp / "playground"
        work.mkdir()
        if practice:
            copy_tree(PRACTICE_FILES, work)
        write_project_files(work, files)          # `source lib.sh` / `bash other.sh` from the working folder
        (tmp / "main.sh").write_text(code, encoding="utf-8")
        env = {**_sandbox_env(tmp), "USER": "learner", "SHELL": "/bin/bash", "TERM": "dumb", "TZ": "UTC"}
        started = _time.perf_counter()
        try:
            proc = _run(["bash", str(tmp / "main.sh")], cwd=work, env=env, input=stdin, timeout=10)
            out, err, code_ = proc.stdout, proc.stderr, proc.returncode
        except subprocess.TimeoutExpired as exc:
            out = (exc.stdout or b"").decode() if isinstance(exc.stdout, bytes) else (exc.stdout or "")
            err, code_ = "⏱️ Stopped after 10 seconds (infinite loop or waiting for input?)", -1
        return {
            "stdout": out[-20000:],
            "stderr": err[-8000:],
            "exit_code": code_,
            "duration_ms": round((_time.perf_counter() - started) * 1000),
        }
    finally:
        _cleanup(tmp)


def _static_check(c: dict, source: str, root: Path) -> tuple[bool, str | None]:
    flags = re.MULTILINE | re.DOTALL
    for rel in c.get("files", []):
        if not (root / rel).exists():
            return False, f"Expected file `{rel}` was not found"
    for pat in c.get("patterns", []):
        if not re.search(pat, source, flags):
            return False, None
    if c.get("any") and not any(re.search(p, source, flags) for p in c["any"]):
        return False, None
    for pat in c.get("not_patterns", []):
        if re.search(pat, source, flags):
            return False, None
    return True, None


def grade(project, filename: str, data: bytes) -> dict[str, Any]:
    """Grade an upload. Returns {score, passed, criteria:[...], import_error}."""
    tmp, root = prepare_workdir(filename, data, project.entrypoint)
    try:
        source = _all_source(root)
        module = project.entrypoint[:-3].replace("/", ".")
        http_checks = [{"id": c["id"], "steps": c["steps"]} for c in project.criteria if c["type"] == "http"]
        http_report = run_http_checks(root, module, http_checks, tmp) if http_checks else {"checks": {}, "import_error": None}
        import_error = http_report.get("import_error")

        results = []
        score = 0
        base_pytest: tuple[bool, str] | None = None
        vitest_criteria = [c for c in project.criteria if c["type"] == "vitest"]
        vitest_results = run_vitest(root, tmp, vitest_criteria) if vitest_criteria else {}
        for c in project.criteria:
            ok, msg = False, None
            if c["type"] == "static":
                if c.get("file"):
                    text = _checked_files(root, c["file"])
                    if text is None:
                        ok, msg = False, f"Expected file `{c['file']}` was not found"
                    else:
                        ok, msg = _static_check(c, text, root)
                else:
                    ok, msg = _static_check(c, source, root)
            elif c["type"] == "http":
                if import_error:
                    msg = "Your app could not be started, so this check could not run."
                else:
                    r = http_report["checks"].get(c["id"], {})
                    ok, msg = bool(r.get("passed")), r.get("message")
            elif c["type"] == "unit":
                ok, msg = run_unit(root, tmp, c)
            elif c["type"] == "vitest":
                ok, msg = vitest_results.get(c["id"], (False, "Not run"))
            elif c["type"] == "tsc":
                ok, msg = run_tsc(root, tmp, c)
            elif c["type"] == "mypy":
                ok, msg = run_mypy(root, tmp, c.get("args", ["--strict", project.entrypoint]))
            elif c["type"] == "pytest" and "mutation" in c:
                if base_pytest is None:
                    base_pytest = run_pytest(root, tmp, 1)
                if not base_pytest[0]:
                    msg = "Your test suite must pass on the original app before bugs can be planted."
                else:
                    ok, msg = run_mutant(root, tmp, c["mutation"])
            elif c["type"] == "pytest":
                ok, msg = run_pytest(root, tmp, int(c.get("min_tests", 1)))
                if base_pytest is None:
                    base_pytest = run_pytest(root, tmp, 1) if not ok else (True, msg)
            if not ok and not msg:
                msg = c.get("hint") or "Requirement not met"
            points = int(c["points"])
            score += points if ok else 0
            results.append({
                "id": c["id"],
                "title": c["title"],
                "category": c.get("category", c["type"]),
                "points": points,
                "earned": points if ok else 0,
                "passed": ok,
                "message": None if ok else msg,
                "hint": None if ok else c.get("hint"),
            })
        return {
            "score": score,
            "passed": score >= project.pass_mark,
            "pass_mark": project.pass_mark,
            "criteria": results,
            "import_error": import_error,
            "files": sorted(str(p.relative_to(root)) for g in SOURCE_GLOBS for p in root.rglob(g) if not any(x in IGNORED_DIRS for x in p.parts))[:50],
        }
    finally:
        _cleanup(tmp)


def run_playground(code: str, request: dict[str, Any]) -> dict[str, Any]:
    tmp = _new_tmp("play_")
    try:
        root = tmp / "src"
        root.mkdir()
        (root / "main.py").write_text(code, encoding="utf-8")
        step = {k: v for k, v in request.items() if k in ("method", "path", "json", "headers", "params", "data")}
        report = run_http_checks(root, "main", [{"id": "play", "steps": [step]}], tmp)
        if report.get("import_error"):
            return {"ok": False, "error": report["import_error"], "stdout": report.get("stdout", "")}
        check = report["checks"].get("play", {})
        responses = check.get("responses", [])
        if not responses:
            return {"ok": False, "error": check.get("message") or "No response", "stdout": report.get("stdout", "")}
        return {"ok": True, "response": responses[-1], "stdout": report.get("stdout", "")}
    finally:
        _cleanup(tmp)
