"""Every project must explain itself: no note may send the learner to a brief that doesn't have the answer, and a starter
entry file marked "leave it as it is" must work with a correct solution."""

import os
import re
import shutil
import subprocess
import sys

import pytest
from _paths import NO_REFERENCE, REFERENCE_SOLUTIONS

from app.config import get_settings
from app.content.loader import ContentRegistry
from app.grader.service import _all_source, _checked_files, _static_check

registry = ContentRegistry()
registry.load(get_settings().content_dir)
PROJECTS = [(t, m) for t in registry.topics.values() for m in t.modules
            if m.project is not None and not m.project.notebook and not m.project.web]


def test_see_the_brief_notes_name_things_the_brief_mentions():
    bad = []
    for topic, module in PROJECTS:
        project = module.project
        for file, text in {project.entrypoint: project.starter or "", **project.starter_files}.items():
            for note in re.findall(r"TODO:(.*?)— see the brief", text):
                names = re.findall(r"/[\w/{}-]+|[A-Za-z_]\w+", note)
                missing = [n for n in names if n not in project.brief]
                if missing or not names:
                    bad.append(f"{topic.slug}/{module.slug} {file}: {', '.join(missing) or 'names nothing'}")
    assert not bad, "say what these are in the starter or the brief:\n" + "\n".join(bad)


def test_every_code_project_shows_an_example():
    bad = [f"{t.slug}/{m.slug}" for t, m in PROJECTS
           if "```" not in m.project.brief and "worked example" not in m.project.brief.lower()]
    assert not bad, f"add a worked example to these briefs: {bad}"


@pytest.mark.skipif(REFERENCE_SOLUTIONS is None, reason=NO_REFERENCE)
def test_ready_made_javascript_entry_files_match_the_solution():
    """The learner never edits these, so an export of a name no spec mentions breaks a correct solution."""
    def exports(source: str) -> list[str]:
        return sorted(line for line in source.splitlines() if line.startswith("export "))

    bad = []
    for topic, module in PROJECTS:
        project = module.project
        if topic.slug not in ("javascript", "typescript", "react") or "Leave it as it is" not in project.brief:
            continue
        folder = next(p for p in (REFERENCE_SOLUTIONS / topic.slug).iterdir() if p.name.endswith(module.slug))
        if exports(project.starter) != exports((folder / project.entrypoint).read_text(encoding="utf-8")):
            bad.append(f"{topic.slug}/{module.slug}")
    assert not bad, f"starter and solution export different names: {bad}"


def test_algorithm_speed_checks_measure_the_code_not_the_computer():
    """Clock time includes pauses of a busy computer, so a correct solution could lose points. Use time.process_time()."""
    bad = [f"{t.slug}/{m.slug} {c['id']}" for t, m in PROJECTS if t.slug in ("dsa", "interview-prep")
           for c in m.project.criteria if re.search(r"perf_counter|monotonic|time\.time\(", c.get("tests") or "")]
    assert not bad, f"these measure clock time: {bad}"


# ---------------------------------------------------------------- projects written in Python
COURSES = ("python", "dsa", "fastapi", "flask", "django", "celery", "redis", "mongodb", "system-design", "git-cicd",
           "interview-prep", "machine-learning", "statistics")
PYTHON = [pytest.param(t.slug, m, id=f"{t.slug}/{m.slug}") for t, m in PROJECTS
          if t.slug in COURSES and m.project.entrypoint.endswith(".py")]
# audit() in this brief reads files that the learner makes up
NOT_A_CONSOLE_SESSION = {"git-cicd/devsecops"}
CONSOLE = [p for p in PYTHON if p.id not in NOT_A_CONSOLE_SESSION
           and (p.values[0] == "python" or ">>>" in p.values[1].project.brief)]
RUN_EXAMPLE = """
import doctest, importlib, sys
sys.path.insert(0, ".")
names = dict(vars(importlib.import_module(sys.argv[1])))
test = doctest.DocTestParser().get_doctest(sys.stdin.read(), names, "brief", "brief", 0)
result = doctest.DocTestRunner(optionflags=doctest.IGNORE_EXCEPTION_DETAIL | doctest.ELLIPSIS, verbose=False).run(test)
sys.exit(1 if result.failed or not result.attempted else 0)
"""


def _python(folder, *args, stdin=""):
    # MongoDB projects read the address when they are imported, and connect later
    env = {**os.environ, "MONGODB_URI": "mongodb://127.0.0.1:1"}
    return subprocess.run([sys.executable, "-B", *args], cwd=folder, input=stdin, capture_output=True, text=True, timeout=90, env=env)


def _module_name(project):
    return project.entrypoint.removesuffix(".py").replace("/", ".")


def _write_starter(project, folder):
    for name, text in {project.entrypoint: project.starter or "", **project.starter_files}.items():
        (folder / name).parent.mkdir(parents=True, exist_ok=True)
        (folder / name).write_text(text, encoding="utf-8")


@pytest.mark.skipif(REFERENCE_SOLUTIONS is None, reason=NO_REFERENCE)
@pytest.mark.parametrize(("course", "module"), CONSOLE)
def test_python_worked_examples_are_true(course, module, tmp_path):
    """Where a brief shows a console session, a finished solution really answers like that."""
    example = "\n".join(b for b in re.findall(r"```(?:python|text)?\n(.*?)```", module.project.brief, re.DOTALL) if ">>>" in b)
    assert example, "the brief has no console example"
    example = re.sub(r"(Traceback \(most recent call last\)):.*", r"\1:\n    ...", example)
    folder = next(p for p in (REFERENCE_SOLUTIONS / course).iterdir() if p.name.endswith(module.slug))
    shutil.copytree(folder, tmp_path, dirs_exist_ok=True)
    done = _python(tmp_path, "-c", RUN_EXAMPLE, _module_name(module.project), stdin=example)
    assert done.returncode == 0, done.stdout + done.stderr


# These can't import as given: wsgi.py (ready-made) calls create_app(), and that is the learner's job
STARTS_LATER = {"flask/deployment", "flask/capstone"}


@pytest.mark.parametrize(("course", "module"), PYTHON)
def test_python_starters_import(course, module, tmp_path):
    """If a starter doesn't import, "Check my code" fails every check until the very last name exists."""
    _write_starter(module.project, tmp_path)
    done = _python(tmp_path, "-c", f"import sys; sys.path.insert(0, '.'); import {_module_name(module.project)}")
    if f"{course}/{module.slug}" in STARTS_LATER:
        assert "NotImplementedError" in done.stderr, "this starter imports now: take it off the list"
    else:
        assert done.returncode == 0, done.stderr


@pytest.mark.parametrize(("course", "module"), PYTHON)
def test_python_starters_get_nothing_for_technique(course, module, tmp_path):
    """Names in a TODO or in the given code mustn't earn the points of a code check."""
    _write_starter(module.project, tmp_path)
    given = []
    for c in module.project.criteria:
        if c["type"] == "static":
            source = _checked_files(tmp_path, c["file"]) if c.get("file") else _all_source(tmp_path)
            if source is not None and _static_check(c, source, tmp_path)[0]:
                given.append(c["id"])
    assert not given, f"the starter already passes {given}"


SPELLINGS = [
    ("python/modules-errors-files", "uses-from", "raise errors.ConfigError('x') from exc", "raise errors.ConfigError('x')"),
    ("python/oop", "style", "@dataclasses.dataclass(frozen=True)\n@property\n@classmethod\n@abc.abstractmethod",
     "@dataclasses.dataclass(frozen=True)\n@property\n@classmethod"),
    ("python/pythonic", "style", "yield 1\n@functools.wraps(func)\n@contextlib.contextmanager", "yield 1\n@contextlib.contextmanager"),
    ("python/quality", "style", "class P(typing.Protocol):\nlogging.getLogger('x')\ndef first[T, D](items): ...",
     "class P:\nlogging.getLogger('x')\ndef first[T, D](items): ..."),
    ("python/stdlib", "style", "re.finditer(p, s)\nCounter(x)\ndeque(x)", "Counter(x)\ndeque(x)"),
    ("fastapi/data-validation", "models", "class Item(pydantic.BaseModel):\n    n: int = Field(gt=0)", "class Item:\n    n: int = Field(gt=0)"),
    ("fastapi/structure-di", "settings-di", "BaseSettings\nlru_cache\nDepends(config.get_settings)", "BaseSettings\nlru_cache\nget_settings()"),
    ("fastapi/structure-di", "service", "class BookmarkService:\nDepends(dependencies.get_bookmark_service)", "class BookmarkService:"),
    ("fastapi/security", "crypto", "from jwt import decode, encode\nOAuth2PasswordBearer(tokenUrl='x')\nbcrypt", "OAuth2PasswordBearer(tokenUrl='x')\nbcrypt"),
    ("fastapi/async-realtime", "async-structure", "from asyncio import gather\nasync def f(): ...\nBackgroundTasks", "async def f(): ...\nBackgroundTasks"),
    ("fastapi/testing", "conftest", "from pytest import fixture\n@fixture\ndef client(): ...", "from pytest import fixture"),
    ("fastapi/testing", "overrides", "app.dependency_overrides = {get_db: fake}", "# dependency_overrides"),
    ("fastapi/testing", "test-db", "get_db\ncreate_engine('sqlite:///:memory:')", "get_db\ncreate_engine('sqlite:///todos.db')"),
    ("fastapi/performance", "lifespan", "app = FastAPI(lifespan=start)\n    app.state.products = []", "# a lifespan = TODO, kept in app.state"),
    ("fastapi/deployment", "dockerfile", "FROM --platform=linux/amd64 python:3.14-slim AS run\nCOPY --chown=app:app requirements.txt ./\n"
     "RUN python -m pip install \\\n    -r requirements.txt\nCOPY . .\nUSER app\nHEALTHCHECK CMD true\nCMD [\"gunicorn\"]",
     "FROM python:3.14-slim\nRUN pip install fastapi\nCOPY requirements.txt .\nUSER app\nHEALTHCHECK CMD true\nCMD [\"gunicorn\"]"),
    ("fastapi/deployment", "ci", "\"on\":\n  push:\nactions/checkout\npytest\ndocker build .", "actions/checkout\npytest\ndocker build ."),
    ("flask/foundations", "app", "app: Flask = flask.Flask(__name__, static_folder=None)", "# TODO: create `app = Flask(__name__)`"),
    ("flask/blueprints-factory", "extension", "def init_app(self, app):\n    app.extensions[\"note_store\"] = {}\ncurrent_app",
     "def init_app(self, app):\n    # app.extensions[\"note_store\"] = {}\ncurrent_app"),
    ("flask/errors-logging", "handlers", "errorhandler(errors.APIError)\nerrorhandler(werkzeug.exceptions.HTTPException)\nerrorhandler(Exception)\nlogger.exception('x')",
     "errorhandler(errors.APIError)\nerrorhandler(Exception)\nlogger.exception('x')"),
    ("flask/testing", "conftest", "@fixture()\ndef app():\n    create_app({'TESTING': True}).test_client()", "def app():\n    create_app({'TESTING': True}).test_client()"),
    ("flask/deployment", "dockerfile", "FROM python:3.14-slim\nENV PYTHONUNBUFFERED=1 \\\n    APP_ENV=production\nCOPY requirements.txt .\n"
     "RUN pip install -r requirements.txt\nUSER app\nHEALTHCHECK --interval=30s \\\n  CMD curl localhost:8000/healthz\n"
     "CMD [\"gunicorn\", \\\n  \"wsgi:app\"]",
     "FROM python:3.14-slim\nENV PYTHONUNBUFFERED=1\nCOPY requirements.txt .\nRUN pip install -r requirements.txt\nUSER app\n"
     "HEALTHCHECK CMD curl localhost:8000/healthz\nCMD [\"gunicorn\", \"wsgi:app\"]"),
    ("interview-prep/coding-method", "style", "def two_sum(n, t):\ndef longest_unique(s):\n    seen = {c: i for i, c in enumerate(s)}",
     "def two_sum(n, t):\ndef longest_unique(s):\n    return 0"),
    ("interview-prep/take-home", "cli", "from sys import argv, stderr\nfrom settle.core import x\ndef main(args):\n    print(1, file=stderr)\nif __name__ == '__main__':",
     "from settle.core import x\ndef main(args):\n    print(1)\nif __name__ == '__main__':"),
    ("redis/fundamentals", "style", "r.scan_iter('x')\nr.incr('n')\nr.setex('k', 5, 'v')", "r.keys('x')\nr.scan_iter('x')\nr.incr('n')\nr.setex('k', 5, 'v')"),
    ("redis/atomicity", "style", "p = r.pipeline()\np.watch('k')\np.multi()\nexcept (WatchError, OSError):\nMAX_RETRIES",
     "p = r.pipeline()\np.watch('k')\np.multi()\nexcept OSError:\nMAX_RETRIES"),
    ("redis/rate-limits-locks", "style", "def fixed_window(u):\n    r.zremrangebyscore()\n    r.watch()\ndef run_exclusive(n):\n    r.set(n, 1, nx=True, px=5)\n    time.time()",
     "def fixed_window(u):\n    r.zremrangebyscore()\n    time.time()\ndef run_exclusive(n):\n    r.watch()\n    r.set(n, 1, nx=True, px=5)"),
]


@pytest.mark.parametrize(("project", "check", "good", "bad"), SPELLINGS, ids=[f"{s[0]}-{s[1]}" for s in SPELLINGS])
def test_code_checks_accept_every_usual_spelling(project, check, good, bad, tmp_path):
    criterion = next(c for c in _project(project).criteria if c["id"] == check)
    for name in criterion.get("files", []):
        (tmp_path / name).parent.mkdir(parents=True, exist_ok=True)
        (tmp_path / name).write_text(good, encoding="utf-8")
    assert _static_check(criterion, good, tmp_path)[0]
    assert not _static_check(criterion, bad, tmp_path)[0]


def _project(name):
    return next(m.project for t, m in PROJECTS if f"{t.slug}/{m.slug}" == name)


def test_find_duplicates_is_timed_by_the_code_not_the_clock():
    tests = next(c["tests"] for c in _project("python/concurrency").criteria if c["id"] == "duplicates")
    assert "process_time" in tests and "perf_counter" not in tests
