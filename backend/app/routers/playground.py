"""The Playground and lesson runners: Python, Bash, FastAPI, TypeScript, JavaScript and React runs, Git, the Python
notebook kernel, saved notebooks and share links."""
from typing import Any, Literal

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import HTMLResponse, Response
from pydantic import BaseModel, Field

from .. import explain as explainer
from .. import metrics, mongo_cli, react_preview, redis_cli, saved_notebooks, snippets, web_runner
from .. import shares as playground_shares
from ..config import get_settings
from ..grader import gitbox
from ..grader import kernel as nb_kernel_mod
from ..grader import notebook as nb_runner
from ..grader.kernel import kernels as nb_kernels
from ..grader.lint import FormatError, format_code, lint_bash, lint_python
from ..grader.live_apps import apps as live_apps
from ..grader.service import (
    PRACTICE_FILES,
    SAMPLE_DATA,
    ProjectFileError,
    SubmissionError,
    compile_react,
    resource_files,
    run_javascript,
    run_playground,
    run_python,
    run_shell,
    run_typescript,
    trace_javascript,
    trace_python,
    trace_shell,
)
from ..ratelimit import limiter
from .learn import DB, CurrentUser
from .projects import clean_files

router = APIRouter(prefix="/api", tags=["playground"])


# ---------------------------------------------------------------- playground
class PlaygroundIn(BaseModel):
    code: str = Field(max_length=20_000)
    method: str = "GET"
    path: str = "/"
    json_body: Any | None = Field(default=None, alias="json")
    headers: dict[str, str] | None = None


# Python, Bash, FastAPI, TypeScript and JavaScript runs share one budget per learner (lesson blocks + Playground).
RUNS_PER_MINUTE = 60
RUN_LIMIT_MESSAGE = f"You've run code {RUNS_PER_MINUTE} times in the last minute"


@router.post("/playground/run")
def playground(body: PlaygroundIn, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    if not body.path.startswith("/"):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Path must start with /")
    req: dict[str, Any] = {"method": body.method, "path": body.path}
    if body.json_body is not None:
        req["json"] = body.json_body
    if body.headers:
        req["headers"] = body.headers
    return run_playground(body.code, req)


class ProjectFile(BaseModel):
    name: str = Field(max_length=160)
    content: str = Field(default="", max_length=20_000)


class PythonRunIn(BaseModel):
    code: str = Field(max_length=20_000)
    stdin: str = Field(default="", max_length=10_000)
    files: list[ProjectFile] = Field(default_factory=list, max_length=20, description="The Playground's other files (utils.py, mypkg/helpers.py…)")

    def extra(self) -> list[dict[str, str]]:
        return [f.model_dump() for f in self.files]


def _bad_file(e: ProjectFileError) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e))


class RedisRunIn(BaseModel):
    code: str = Field(max_length=20_000)


@router.post("/playground/redis")
def redis_playground(body: RedisRunIn, user: CurrentUser) -> dict[str, Any]:
    """The Redis Playground: Redis commands, one per line, run on a fresh in-memory server; replies like redis-cli."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    return redis_cli.run_commands(body.code)


@router.post("/playground/redis/trace")
def redis_trace(body: RedisRunIn, user: CurrentUser) -> dict[str, Any]:
    """The Redis step-through: one step per command, with its reply and every key's value after it."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    return redis_cli.trace_commands(body.code)


class MongoRunIn(BaseModel):
    code: str = Field(max_length=20_000)


@router.post("/playground/mongodb")
def mongodb_playground(body: MongoRunIn, user: CurrentUser) -> dict[str, Any]:
    """The MongoDB Playground and ```mongo-run lesson blocks: mongosh commands on a fresh, real MongoDB server."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    return mongo_cli.run_commands(body.code)


@router.post("/playground/mongodb/trace")
def mongodb_trace(body: MongoRunIn, user: CurrentUser) -> dict[str, Any]:
    """The MongoDB step-through: one step per command, with its reply and every collection's documents after it."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    return mongo_cli.trace_commands(body.code)


@router.post("/playground/python")
def python_playground(body: PythonRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a plain Python snippet (```python-run lesson blocks, the Playground with its extra files)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    try:
        return run_python(body.code, body.stdin, body.extra())
    except ProjectFileError as e:
        raise _bad_file(e) from e


class TraceIn(BaseModel):
    code: str = Field(max_length=10_000)
    stdin: str = Field(default="", max_length=10_000)
    files: list[ProjectFile] = Field(default_factory=list, max_length=20, description="The Playground's or project's other files")
    setup: str = Field(default="", max_length=100_000, description="Run first, not stepped through (a notebook's earlier cells)")
    sample_data: bool = Field(default=False, description="The notebook's data/*.csv files are there")
    language: Literal["python", "javascript", "typescript", "bash"] = "python"
    practice: bool = Field(default=False, description="Bash: start in the Playground's practice files")


@router.post("/playground/trace")
def trace_playground(body: TraceIn, user: CurrentUser) -> dict[str, Any]:
    """Step-through visualizer: run a short program and return every line's stack, variables and objects."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    try:
        files = [f.model_dump() for f in body.files]
        if body.language == "bash":
            return trace_shell(body.code, body.stdin, files, body.practice)
        if body.language in ("javascript", "typescript"):
            return trace_javascript(body.code, body.stdin, files, typescript=body.language == "typescript")
        return trace_python(body.code, body.stdin, files, body.setup, body.sample_data)
    except ProjectFileError as e:
        raise _bad_file(e) from e


class FormatIn(BaseModel):
    lang: Literal["python", "bash"]
    code: str = Field(max_length=50_000)
    indent: int = Field(default=4, ge=0, le=8)


@router.post("/playground/format")
def format_document(body: FormatIn, user: CurrentUser) -> dict[str, Any]:
    """Format document (Shift+Alt+F): Python with ruff format, Bash with shfmt. JavaScript, TypeScript, HTML and CSS
    are formatted in the browser (Prettier)."""
    limiter.hit(f"format:{user.id}", 120, 60, "You formatted code 120 times in the last minute")
    if not body.code.strip():
        return {"code": body.code}
    try:
        return {"code": format_code(body.lang, body.code, body.indent)}
    except FormatError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


class LintIn(BaseModel):
    lang: Literal["python", "bash"]
    code: str = Field(max_length=50_000)
    mode: Literal["full", "syntax"] = "full"
    # the notebook's other cells: calls to functions defined there are checked too (Python only)
    context: list[str] = Field(default_factory=list, max_length=200)
    # the Playground's other Python files {module name: source}: calls to functions imported from them are checked
    modules: dict[str, str] = Field(default_factory=dict, max_length=200)


@router.post("/playground/lint")
def lint_code(body: LintIn, user: CurrentUser) -> dict[str, Any]:
    """Problems for the editor (squiggles, gutter, Problems panel): Python — compiler + Pyflakes; Bash — ShellCheck.
    Editors ask after a short pause in typing, so this has its own, generous limit."""
    limiter.hit(f"lint:{user.id}", 240, 60, "The editor checked your code 240 times in the last minute")
    if not body.code.strip():
        return {"problems": []}
    context = [c[:50_000] for c in body.context][:200]
    if sum(len(c) for c in context) > 400_000:
        context = []                                     # too big to be worth it: check the cell on its own
    modules = {k[:200]: v[:50_000] for k, v in list(body.modules.items())[:200]}
    if sum(len(v) for v in modules.values()) > 400_000:
        modules = {}
    problems = lint_python(body.code, body.mode, context, modules) if body.lang == "python" else lint_bash(body.code)
    return {"problems": problems}


class ShellRunIn(PythonRunIn):
    practice: bool = Field(default=False, description="Start in a fresh copy of the practice files (the Playground's Bash tab)")


@router.post("/playground/shell")
def shell_playground(body: ShellRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a bash snippet in a throwaway directory: empty for ```bash-run lesson blocks, the practice file tree for
    the Playground. Every run starts from a fresh copy, so nothing a script changes is kept."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    try:
        return run_shell(body.code, body.stdin, practice=body.practice, files=body.extra())
    except ProjectFileError as e:
        raise _bad_file(e) from e


class GitRunIn(BaseModel):
    command: str = Field(default="", max_length=2000)
    state: str | None = Field(default=None, max_length=3_000_000, description="The packed repository from the last run")
    scenario: str | None = Field(default=None, max_length=40, description="Start from this scenario (when there's no state)")
    write_path: str | None = Field(default=None, max_length=200)
    write_content: str | None = Field(default=None, max_length=100_000)
    setup: str | None = Field(default=None, max_length=8_000, description="A lesson lab's setup script (when there's no state)")
    checks: list[str] | None = Field(default=None, max_length=12, description="A lesson lab's checks — shell tests run after the command")


@router.get("/playground/git/scenarios")
def git_scenarios(user: CurrentUser) -> dict[str, Any]:
    """Starting repositories for the Git playground, each with a short task."""
    return {"scenarios": gitbox.scenarios()}


@router.post("/playground/git")
def git_playground(body: GitRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run one command in the learner's throwaway repository (sent back and forth as `state`) and return the output,
    the new state and the commit graph for the history diagram."""
    limiter.hit(f"git:{user.id}", 60, 60, "You've run 60 git commands in the last minute")
    write = {"path": body.write_path, "content": body.write_content or ""} if body.write_path else None
    try:
        if body.checks and any(len(c) > 1000 for c in body.checks):
            raise gitbox.GitBoxError("A check is too long.")
        return gitbox.run(body.command, body.state, body.scenario, write, body.setup, body.checks)
    except gitbox.GitBoxError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


class ShareIn(BaseModel):
    kind: str = Field(max_length=20)
    title: str = Field(default="", max_length=120)
    payload: dict[str, Any]


@router.post("/playground/shares", status_code=status.HTTP_201_CREATED)
def share_playground(body: ShareIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Save a copy of a Playground tab behind an unguessable link (/playground?share=<id>)."""
    limiter.hit(f"share:{user.id}", 30, 3600, "You've made 30 share links in the last hour")
    try:
        return playground_shares.create(db, user, body.kind, body.title, body.payload)
    except playground_shares.ShareError as e:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e)) from e


@router.get("/playground/shares/{share_id}")
def open_playground_share(share_id: str, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Open a shared playground (anyone signed in with the link gets their own copy)."""
    found = playground_shares.open_share(db, user, share_id[:32])
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "That shared link doesn't exist — it may have been deleted.")
    return found


@router.delete("/playground/shares/{share_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_playground_share(share_id: str, db: DB, user: CurrentUser) -> Response:
    if not playground_shares.delete(db, user, share_id[:32]):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such link of yours.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/me/shares")
def my_playground_shares(db: DB, user: CurrentUser) -> dict[str, Any]:
    return {"shares": playground_shares.mine(db, user)}


class SavedNotebookIn(BaseModel):
    title: str | None = Field(default=None, max_length=120)
    cells: list[dict[str, Any]] | None = Field(default=None, max_length=201)
    files: dict[str, Any] | None = None           # {"files": [{path, content, encoding}], "dirs": [...]}


def _notebook_error(e: saved_notebooks.NotebookError) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e))


@router.get("/playground/notebooks")
def list_saved_notebooks(db: DB, user: CurrentUser) -> dict[str, Any]:
    """Your saved Playground notebooks, most recently changed first (titles only)."""
    return {"notebooks": saved_notebooks.listing(db, user), "max": saved_notebooks.MAX_PER_USER}


@router.post("/playground/notebooks", status_code=status.HTTP_201_CREATED)
def create_saved_notebook(body: SavedNotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"nb-save:{user.id}", 60, 3600, "You've saved 60 notebooks in the last hour")
    try:
        return saved_notebooks.create(db, user, body.title, body.cells or [], body.files)
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e


@router.get("/playground/notebooks/{nb_id}")
def get_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> dict[str, Any]:
    found = saved_notebooks.get(db, user, nb_id)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.put("/playground/notebooks/{nb_id}")
def update_saved_notebook(nb_id: int, body: SavedNotebookIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Rename and/or save the cells (the Playground autosaves a moment after you stop typing)."""
    limiter.hit(f"nb-autosave:{user.id}", 600, 3600)
    try:
        found = saved_notebooks.update(db, user, nb_id, body.title, body.cells, body.files)
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.post("/playground/notebooks/{nb_id}/duplicate", status_code=status.HTTP_201_CREATED)
def duplicate_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> dict[str, Any]:
    try:
        found = saved_notebooks.duplicate(db, user, nb_id)
    except saved_notebooks.NotebookError as e:
        raise _notebook_error(e) from e
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    return found


@router.delete("/playground/notebooks/{nb_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_saved_notebook(nb_id: int, db: DB, user: CurrentUser) -> Response:
    if not saved_notebooks.delete(db, user, nb_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such notebook of yours.")
    nb_kernels.shutdown(user.id, f"saved-{nb_id}")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


class SnippetIn(BaseModel):
    lang: str | None = Field(default=None, max_length=20)
    title: str | None = Field(default=None, max_length=120)
    files: list[dict[str, Any]] | None = Field(default=None, max_length=21)
    stdin: str | None = Field(default=None, max_length=10_000)


def _snippet_error(e: snippets.SnippetError) -> HTTPException:
    return HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, str(e))


@router.get("/playground/snippets")
def list_snippets(db: DB, user: CurrentUser, lang: str | None = None) -> dict[str, Any]:
    """Your saved Playground programs (all, or one language's), most recently changed first."""
    return {"snippets": snippets.listing(db, user, lang), "max": snippets.MAX_PER_USER}


@router.post("/playground/snippets", status_code=status.HTTP_201_CREATED)
def create_snippet(body: SnippetIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"snip-save:{user.id}", 60, 3600, "You've saved 60 snippets in the last hour")
    try:
        return snippets.create(db, user, body.lang or "", body.title, body.files or [], body.stdin or "")
    except snippets.SnippetError as e:
        raise _snippet_error(e) from e


@router.get("/playground/snippets/{sid}")
def get_snippet(sid: int, db: DB, user: CurrentUser) -> dict[str, Any]:
    found = snippets.get(db, user, sid)
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such snippet of yours.")
    return found


@router.put("/playground/snippets/{sid}")
def update_snippet(sid: int, body: SnippetIn, db: DB, user: CurrentUser) -> dict[str, Any]:
    """Rename and/or save the files (⌘/Ctrl + S in the Playground)."""
    limiter.hit(f"snip-update:{user.id}", 600, 3600)
    try:
        found = snippets.update(db, user, sid, body.title, body.files, body.stdin)
    except snippets.SnippetError as e:
        raise _snippet_error(e) from e
    if found is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such snippet of yours.")
    return found


@router.delete("/playground/snippets/{sid}", status_code=status.HTTP_204_NO_CONTENT)
def delete_snippet(sid: int, db: DB, user: CurrentUser) -> Response:
    if not snippets.delete(db, user, sid):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "No such snippet of yours.")
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/playground/shell/files")
def shell_practice_files(user: CurrentUser) -> dict[str, Any]:
    """The practice files the Bash playground starts in (for the file browser)."""
    return {"files": resource_files(PRACTICE_FILES)}


class ScratchCell(BaseModel):
    id: str = Field(max_length=40)
    code: str = Field(default="", max_length=20_000)


class ScratchNotebookIn(BaseModel):
    cells: list[ScratchCell] = Field(max_length=60)
    upto: str | None = Field(default=None, max_length=40)


@router.post("/playground/notebook")
def notebook_playground(body: ScratchNotebookIn, user: CurrentUser) -> dict[str, Any]:
    """Run a scratch notebook's code cells (up to `upto`) in one fresh sandboxed process, sharing variables like
    Jupyter. The sample datasets are available as data/*.csv; charts come back as PNG images."""
    limiter.hit(f"notebook:{user.id}", 40, 60, "You've run notebook cells 40 times in the last minute")
    if sum(len(c.code) for c in body.cells) > 100_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The notebook is too large to run (100 000 characters max).")
    cells = []
    for c in body.cells:
        cells.append({"id": c.id, "code": c.code, "check": None})
        if body.upto is not None and c.id == body.upto:
            break
    return nb_runner.execute(cells, sample_data=True)


class NotebookFile(BaseModel):
    """A file of the notebook's working folder (helpers.py, data you uploaded…) — kept in the browser and the
    saved notebook, written into the kernel's folder before each run. `keep`: it's there already (a file a cell
    made that the browser only lists)."""
    path: str = Field(min_length=1, max_length=200)
    content: str | None = Field(default=None, max_length=700_000)
    encoding: Literal["utf-8", "base64"] = "utf-8"
    keep: bool = False


class KernelRunIn(BaseModel):
    nb: str = Field(min_length=1, max_length=40)
    kernel_id: str | None = Field(default=None, max_length=40)
    setup: list[ScratchCell] = Field(default_factory=list, max_length=60)   # replayed quietly if the kernel is new
    cells: list[ScratchCell] = Field(default_factory=list, max_length=60)   # none: just start the kernel (Tab, Shift+Tab)
    files: list[NotebookFile] | None = Field(default=None, max_length=300)
    dirs: list[str] = Field(default_factory=list, max_length=100)
    replay: bool = False      # replay `setup` even on a running kernel — one started empty, before any cell ran



class KernelIn(BaseModel):
    nb: str = Field(min_length=1, max_length=40)


class KernelAskIn(KernelIn):
    code: str = Field(max_length=20_000)
    pos: int = Field(ge=0, le=20_000)


class KernelInspectIn(KernelIn):
    name: str = Field(min_length=1, max_length=200)


@router.post("/playground/kernel/run")
def kernel_run(body: KernelRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run cells in the notebook's live kernel (variables stay between runs, like Jupyter). When the kernel is new —
    first run, or it was closed while idle — the `setup` cells (those above) are replayed first, quietly."""
    limiter.hit(f"notebook:{user.id}", 40, 60, "You've run notebook cells 40 times in the last minute")
    if sum(len(c.code) for c in [*body.setup, *body.cells]) > 100_000:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The notebook is too large to run (100 000 characters max).")
    files = None
    if body.files is not None:
        files = [f.model_dump() for f in body.files]
        if sum(len(f["content"] or "") for f in files) > nb_kernel_mod.MAX_SYNC_BYTES:
            raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "The notebook's files are too large to run (1.5 MB in all) — delete a big one.")
    try:
        return nb_kernels.run(user.id, body.nb, body.kernel_id, [c.model_dump() for c in body.setup], [c.model_dump() for c in body.cells],
                              files, [d[:200] for d in body.dirs], replay=body.replay)
    except SubmissionError as e:
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, str(e)) from None


@router.post("/playground/kernel/complete")
def kernel_complete(body: KernelAskIn, user: CurrentUser) -> dict[str, Any]:
    """Tab completion from the live kernel: the variables, their attributes, a DataFrame's columns, file names."""
    limiter.hit(f"nb-ask:{user.id}", 400, 60, "Too many suggestions asked for in a minute")
    reply = nb_kernels.ask(user.id, body.nb, {"op": "complete", "code": body.code, "pos": body.pos})
    return {"result": (reply or {}).get("result")}


@router.post("/playground/kernel/doc")
def kernel_doc(body: KernelAskIn, user: CurrentUser) -> dict[str, Any]:
    """Shift+Tab help from the live kernel: the signature and docstring of the name at the cursor."""
    limiter.hit(f"nb-ask:{user.id}", 400, 60, "Too many lookups in a minute")
    reply = nb_kernels.ask(user.id, body.nb, {"op": "doc", "code": body.code, "pos": body.pos})
    return reply or {"error": "Run a cell first — help comes from the running kernel."}


class KernelInputIn(KernelIn):
    value: str = Field(default="", max_length=10_000)
    cancel: bool = False


@router.post("/playground/kernel/input")
def kernel_input(body: KernelInputIn, user: CurrentUser) -> dict[str, Any]:
    """The answer to an input() the running cell is waiting for (or cancel: Stop) → the run goes on and answers like
    /kernel/run — the finished cells, or the next prompt."""
    limiter.hit(f"notebook-input:{user.id}", 120, 60, "You've answered input() 120 times in the last minute")
    try:
        return nb_kernels.answer(user.id, body.nb, body.value, body.cancel)
    except SubmissionError as e:
        raise HTTPException(status.HTTP_409_CONFLICT, str(e)) from None


@router.post("/playground/kernel/interrupt")
def kernel_interrupt(body: KernelIn, user: CurrentUser) -> dict[str, Any]:
    """Stop the cell that is running (KeyboardInterrupt) — the kernel and its variables survive."""
    return {"interrupted": nb_kernels.interrupt(user.id, body.nb)}


@router.post("/playground/kernel/restart")
def kernel_restart(body: KernelIn, user: CurrentUser) -> dict[str, Any]:
    """Throw the kernel away (all variables are forgotten); the next run starts a fresh one."""
    return {"stopped": nb_kernels.shutdown(user.id, body.nb) > 0}


@router.post("/playground/kernel/inspect")
def kernel_inspect(body: KernelInspectIn, user: CurrentUser) -> dict[str, Any]:
    """A closer look at one variable (a DataFrame's first rows and column types, a list's contents…)."""
    return nb_kernels.inspect(user.id, body.nb, body.name)


@router.get("/playground/notebook/datasets")
def notebook_datasets(user: CurrentUser) -> dict[str, Any]:
    """The sample CSVs the notebook playground can read, with their columns and first rows."""
    out = []
    for f in resource_files(SAMPLE_DATA, max_chars=1200):
        lines = f["content"].splitlines()
        out.append({"path": f"data/{f['path']}", "rows": f["lines"] - 1, "columns": lines[0].split(",") if lines else [],
                    "preview": lines[:6], "bytes": f["bytes"]})
    return {"datasets": out}


class TypeScriptRunIn(BaseModel):
    code: str = Field(max_length=30_000)
    stdin: str = Field(default="", max_length=10_000)
    files: list[ProjectFile] = Field(default_factory=list, max_length=20, description="The Playground's other files")

    def extra(self) -> list[dict[str, str]]:
        return [f.model_dump() for f in self.files]


@router.post("/playground/typescript")
def typescript_playground(body: TypeScriptRunIn, user: CurrentUser) -> dict[str, Any]:
    """Type-check (tsc --strict) and run a TypeScript snippet (```ts-run lesson blocks and the Playground)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    try:
        return run_typescript(body.code, body.stdin, body.extra())
    except ProjectFileError as e:
        raise _bad_file(e) from e


class JavaScriptRunIn(TypeScriptRunIn):
    html: str | None = Field(default=None, max_length=30_000)   # DOM lessons: run against this page


@router.post("/playground/javascript")
def javascript_playground(body: JavaScriptRunIn, user: CurrentUser) -> dict[str, Any]:
    """Run a JavaScript snippet with Node.js in the sandbox (the Playground's JavaScript tab)."""
    limiter.hit(f"run:{user.id}", RUNS_PER_MINUTE, 60, RUN_LIMIT_MESSAGE)
    try:
        return run_javascript(body.code, body.stdin, body.html, body.extra())
    except ProjectFileError as e:
        raise _bad_file(e) from e


class ReactRunIn(BaseModel):
    code: str = Field(max_length=30_000)
    lang: Literal["jsx", "tsx"] = "jsx"
    files: list[ProjectFile] = Field(default_factory=list, max_length=20, description="The React tab's other files")


@router.post("/playground/react")
def react_playground(body: ReactRunIn, user: CurrentUser) -> dict[str, Any]:
    """Compile a ```jsx-run lesson snippet or the Playground's React tab; the browser shows it via /api/preview/<id>
    in a sandboxed iframe."""
    limiter.hit(f"react:{user.id}", 60, 60, "The React preview has rebuilt 60 times in the last minute")            # the Playground auto-runs while you type
    try:
        result = compile_react(body.code, body.lang, [f.model_dump() for f in body.files])
    except ProjectFileError as e:
        raise _bad_file(e) from e
    if not result["ok"]:
        return {"ok": False, "error": result["error"]}
    return {"ok": True, "preview_id": react_preview.save(result["js"], result.get("css", "")), "bytes": len(result["js"])}


@router.get("/preview/web-runner", include_in_schema=False)
def web_runner_page() -> Response:
    """The HTML & CSS runner page (lessons, the Playground and the skills tests show learner pages in it). Static, so
    no login — an iframe can't send one; isolated by its own CSP sandbox like the React previews."""
    page, nonce = web_runner.page()
    return HTMLResponse(page, headers={
        "Content-Security-Policy": web_runner.csp(nonce),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
    })


class WebPageIn(BaseModel):
    html: str = Field(default="", max_length=200_000)
    css: str = Field(default="", max_length=200_000)


@router.post("/playground/web/page")
def open_web_page(body: WebPageIn, user: CurrentUser) -> dict[str, Any]:
    """Keep an HTML & CSS page for an hour so it opens in a tab of its own (/api/preview/page/<id>)."""
    limiter.hit(f"webpage:{user.id}", 60, 60, "You've opened 60 pages in a new tab in the last minute")
    pid = web_runner.save_page(body.html, body.css)
    return {"id": pid, "url": f"/api/preview/page/{pid}"}


@router.get("/preview/page/{page_id}", include_in_schema=False)
def web_page(page_id: str) -> Response:
    page = web_runner.load_page(page_id)
    headers = {"Content-Security-Policy": web_runner.PAGE_CSP, "Cache-Control": "no-store",
               "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"}
    if page is None:
        return HTMLResponse("<p style='font-family:sans-serif'>This page expired — open it in a new tab again.</p>",
                            status_code=404, headers=headers)
    return HTMLResponse(page, headers=headers)


# ---- the Python tab's FastAPI app, live in a browser tab (like a project's "Open app") ----

class PlaygroundAppIn(BaseModel):
    code: str = Field(max_length=20_000)
    files: list[ProjectFile] = Field(default_factory=list, max_length=20)


PLAYGROUND_APP = "playground/python"


@router.post("/playground/app")
def start_playground_app(body: PlaygroundAppIn, user: CurrentUser) -> dict[str, Any]:
    limiter.hit(f"project-app:{user.id}", 40, 600, "You've started your app 40 times in 10 minutes")
    files = {"main.py": body.code, **{f.name: f.content for f in body.files}}
    try:
        return live_apps.start(user.id, PLAYGROUND_APP, "main.py", clean_files("main.py", files))
    except SubmissionError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(exc)) from exc


@router.get("/playground/app")
def playground_app_status(user: CurrentUser) -> dict[str, Any]:
    return live_apps.status(user.id, PLAYGROUND_APP)


@router.delete("/playground/app")
def stop_playground_app(user: CurrentUser) -> dict[str, Any]:
    return {"stopped": live_apps.stop(user.id, PLAYGROUND_APP)}


@router.get("/preview/{preview_id}", include_in_schema=False)
def react_preview_page(preview_id: str) -> Response:
    """Serve a compiled preview (unguessable, short-lived id; isolated by its own CSP sandbox)."""
    found = react_preview.load(preview_id)
    if not found:
        return HTMLResponse("<p style='font-family:sans-serif'>This preview expired — press Run again.</p>", status_code=404,
                            headers={"Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; sandbox"})
    page, nonce = found
    return HTMLResponse(page, headers={
        "Content-Security-Policy": react_preview.csp(nonce),
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
    })


# ---------------------------------------------------------------- explain this error (Claude API)
class ExplainFile(BaseModel):
    name: str = Field(max_length=200)
    content: str = Field(max_length=100_000)


class ExplainIn(BaseModel):
    lang: Literal["python", "javascript", "typescript", "bash"]
    files: list[ExplainFile] = Field(min_length=1, max_length=40)
    error: str = Field(min_length=1, max_length=100_000)


@router.get("/playground/explain")
def explain_status(user: CurrentUser) -> dict[str, Any]:
    """Whether the "Explain this error" button is shown."""
    return {"enabled": explainer.enabled()}


@router.post("/playground/explain")
def explain_error(body: ExplainIn, user: CurrentUser) -> dict[str, Any]:
    if not explainer.enabled():
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Explaining errors isn't turned on on this site.")
    s = get_settings()
    try:
        limiter.hit(f"explain:{user.id}", s.explain_per_user_per_hour, 3600,
                    f"You've asked for {s.explain_per_user_per_hour} explanations in the last hour")
        limiter.hit("explain:site", s.explain_per_site_per_day, 86400,
                    "The site has used up today's explanations")
    except HTTPException:
        metrics.EXPLAIN.labels("limited").inc()
        raise
    try:
        answer = explainer.explain(body.lang, [(f.name, f.content) for f in body.files], body.error)
    except HTTPException as e:
        metrics.EXPLAIN.labels("refused" if e.status_code == 422 else "error").inc()
        raise
    metrics.EXPLAIN.labels("ok").inc()
    return answer
