"""Build the Python completion data — what the Python editors suggest after `import `, `math.`, `np.`, `df.` … Run it
with the backend's Python, so suggestions match what really runs in the sandbox, then split it into the editor's
core (frontend/src/lib/pythonCompletions.json) and one file per package (frontend/public/pycomplete/):

    docker compose exec -T backend python - < scripts/make_python_completions.py > /tmp/py.json
    python3 scripts/split_python_completions.py /tmp/py.json

Each module/class maps to its public members as [name, kind, signature, first line of the docstring], kind being
f(unction) c(lass) m(odule) v(alue) p(roperty/attribute).

With --docs it prints the whole docstrings instead — {module or class: {member: docstring, "__doc__": the module's}},
only where there's more than the first line, and "__sigs__": {member: its whole signature} where the completion
data shortened it — which scripts/make_python_docs.sh splits into frontend/public/pydocs/
(one small file per module / class, fetched the first time a hover card or parameter hint needs it).
"""
import importlib
import inspect
import json
import re
import sys
import typing
import warnings

warnings.filterwarnings("ignore")

MODULES = [
    # built-in functions and types (hover docs for print, len, range… — not offered after `import `)
    "builtins",
    # standard library
    "abc", "argparse", "array", "asyncio", "base64", "bisect", "calendar", "collections", "collections.abc", "contextlib",
    "copy", "csv", "dataclasses", "datetime", "decimal", "difflib", "enum", "fractions", "functools", "glob", "hashlib",
    "heapq", "html", "http", "io", "itertools", "json", "logging", "math", "operator", "os", "os.path", "pathlib",
    "pickle", "platform", "pprint", "queue", "random", "re", "secrets", "shutil", "statistics", "string", "struct",
    "subprocess", "sys", "tempfile", "textwrap", "threading", "time", "timeit", "typing", "unicodedata", "unittest",
    "urllib", "urllib.parse", "urllib.request", "uuid", "zoneinfo", "zipfile",
    # data & science (installed in the sandbox)
    "numpy", "numpy.random", "numpy.linalg", "pandas", "matplotlib", "matplotlib.pyplot", "seaborn",
    "scipy", "scipy.stats", "scipy.optimize", "sklearn", "sklearn.model_selection", "sklearn.linear_model",
    "sklearn.metrics", "sklearn.preprocessing", "sklearn.tree", "sklearn.ensemble", "sklearn.cluster",
    "sklearn.datasets", "sklearn.neighbors", "requests",
    # more of the standard library the projects use
    "binascii", "concurrent", "concurrent.futures", "dis", "zlib",
    # web APIs, databases, testing and ops — what the FastAPI, System Design, Git & CI/CD projects import
    # (scripts/check_python_completions.py checks every project's imports are here)
    "fastapi", "fastapi.responses", "fastapi.security", "fastapi.testclient", "fastapi.exceptions", "fastapi.encoders",
    "fastapi.middleware", "fastapi.middleware.cors", "fastapi.staticfiles", "starlette", "starlette.status", "pydantic",
    "pydantic_settings", "sqlalchemy", "sqlalchemy.orm", "sqlalchemy.exc", "sqlalchemy.pool", "httpx", "pytest", "jwt",
    "bcrypt", "redis", "prometheus_client", "yaml", "uvicorn",
    # what the lessons' examples import too (scripts/check_python_completions.py --lessons)
    "contextvars", "multiprocessing", "matplotlib.animation", "matplotlib.dates", "matplotlib.ticker", "sklearn.decomposition",
    "PIL", "PIL.Image", "joblib", "alembic", "celery", "celery.result", "pwdlib", "pydantic.alias_generators", "redis.asyncio",
    "slowapi", "slowapi.errors", "slowapi.util", "sqlalchemy.ext.asyncio", "starlette.concurrency", "starlette.exceptions",
]
CLASSES = {
    "str": str, "list": list, "dict": dict, "set": set, "tuple": tuple, "int": int, "float": float, "bytes": bytes,
}
DOTTED_CLASSES = [
    "pandas.DataFrame", "pandas.Series", "pandas.Index", "pandas.core.groupby.DataFrameGroupBy",
    "pandas.core.groupby.SeriesGroupBy", "pandas.Timestamp", "numpy.ndarray", "numpy.random.Generator",
    "datetime.datetime", "datetime.date", "datetime.timedelta", "pathlib.Path", "collections.Counter",
    "collections.defaultdict", "collections.deque", "collections.OrderedDict", "re.Match", "re.Pattern",
    "matplotlib.axes.Axes", "matplotlib.figure.Figure", "io.TextIOWrapper", "requests.Response", "decimal.Decimal",
    "fractions.Fraction", "concurrent.futures.ThreadPoolExecutor", "concurrent.futures.Future",
    # FastAPI & co: `app.`, `router.`, `request.`, `client.`, `response.`, `db.` and your pydantic models' own methods
    "fastapi.FastAPI", "fastapi.APIRouter", "fastapi.Request", "fastapi.Response", "fastapi.BackgroundTasks",
    "fastapi.WebSocket", "fastapi.HTTPException", "fastapi.testclient.TestClient", "httpx.Response", "httpx.Client",
    "pydantic.BaseModel", "pydantic_settings.BaseSettings", "sqlalchemy.orm.Session", "sqlalchemy.engine.Engine",
    "sqlalchemy.engine.Result", "sqlalchemy.sql.Select", "redis.Redis", "pytest.MonkeyPatch",
]

# Attributes set in __init__ (response.status_code, app.dependency_overrides…) aren't on the class: one sample object
# of these classes adds them. Each builder takes the imported module of the class.
SAMPLES = {
    "httpx.Response": lambda httpx: httpx.Response(200, request=httpx.Request("GET", "http://example.com")),
    "fastapi.HTTPException": lambda fastapi: fastapi.HTTPException(404, "Not found"),
    "fastapi.FastAPI": lambda fastapi: fastapi.FastAPI(),
    "fastapi.APIRouter": lambda fastapi: fastapi.APIRouter(),
}


def instance_members(dotted, known):
    """[name, 'p', '', type] for the attributes a sample object has that its class doesn't."""
    if dotted not in SAMPLES:
        return []
    try:
        obj = SAMPLES[dotted](importlib.import_module(dotted.rpartition(".")[0]))
    except Exception:
        return []
    return [[n, "p", "", type(v).__name__] for n, v in sorted(vars(obj).items()) if not n.startswith("_") and n not in known]


def kind(obj):
    if inspect.ismodule(obj):
        return "m"
    if inspect.isclass(obj):
        return "c"
    if callable(obj):
        return "f"
    if isinstance(obj, (property,)) or type(obj).__name__ in ("getset_descriptor", "member_descriptor", "cached_property", "AccessorProperty", "CachedAccessor"):
        return "p"
    return "v"


def _plain(annotation):
    """Annotated[int, Doc("…")] → int: FastAPI documents every parameter that way, which buries the type."""
    if typing.get_origin(annotation) is typing.Annotated:
        return typing.get_args(annotation)[0]
    return annotation


def clean_signature(obj):
    """The signature as text, readable: no self, no Annotated[…, Doc(…)] wrappers, no memory addresses."""
    try:
        sig = inspect.signature(obj)
    except (TypeError, ValueError):
        return ""
    try:
        sig = sig.replace(parameters=[p.replace(annotation=_plain(p.annotation)) for p in sig.parameters.values()],
                          return_annotation=_plain(sig.return_annotation))
    except (TypeError, ValueError):
        pass
    s = str(sig).replace("self, ", "").replace("(self)", "()").replace("(/, ", "(").replace("(/)", "()")
    return re.sub(r" at 0x[0-9a-f]+>", ">", s)


def signature(obj):
    s = clean_signature(obj)
    return s if len(s) <= 72 else s[:69] + "…)"


def doc(obj):
    try:
        d = inspect.getdoc(obj) or ""
    except Exception:
        return ""
    # the first real sentence: pydantic / FastAPI docstrings open with mkdocs banners ("!!! abstract …") and doc links
    line = next((x.strip() for x in d.splitlines() if x.strip() and not x.strip().startswith(("!!!", "[", "<", ":::", "```"))), "")
    return line if len(line) <= 100 else line[:97] + "…"


FULL_MAX = 20_000                      # characters per docstring (a few pandas ones are longer)


def full_doc(obj):
    try:
        d = inspect.getdoc(obj) or ""
    except Exception:
        return ""
    d = d.strip()
    if "\n" not in d and len(d) <= 100:        # the completion data already has it whole
        return ""
    return d if len(d) <= FULL_MAX else d[:FULL_MAX].rstrip() + "\n\n…"


def full_signature(obj):
    """The whole signature, when signature() had to shorten it (it keeps the completion data small)."""
    s = clean_signature(obj)
    return s if len(s) > 72 else ""


def full_docs(obj, names=None):
    out = {}
    sigs = {}
    for name in sorted(names if names is not None else dir(obj)):
        if name.startswith("_"):
            continue
        try:
            value = getattr(obj, name)
        except Exception:
            continue
        if not (callable(value) or inspect.ismodule(value) or isinstance(inspect.getattr_static(obj, name, None), property)):
            continue
        d = full_doc(value)
        if d:
            out[name] = d
        sig = full_signature(value) if callable(value) else ""
        if sig:
            sigs[name] = sig
    if sigs:
        out["__sigs__"] = sigs
    return out


def members(obj, names=None):
    out = []
    exported = set(getattr(obj, "__all__", None) or []) if inspect.ismodule(obj) else set()
    for name in sorted(names if names is not None else dir(obj)):
        if name.startswith("__") or (name.startswith("_") and name not in exported):   # __all__ wins: slowapi._rate_limit_exceeded_handler
            continue
        try:
            value = inspect.getattr_static(obj, name) if inspect.isclass(obj) else getattr(obj, name)
        except Exception:
            continue
        k = kind(value)
        if inspect.isclass(obj) and k in ("f",) and isinstance(value, (staticmethod, classmethod)):
            value = getattr(obj, name)
        if k == "v" and inspect.isclass(obj) and type(value).__name__ in ("function", "method_descriptor", "wrapper_descriptor", "builtin_function_or_method", "classmethod", "staticmethod"):
            k = "f"
        sig = signature(getattr(obj, name, value)) if k in ("f", "c") else ""
        out.append([name, k, sig, doc(getattr(obj, name, value)) if k != "v" else type(value).__name__])
    return out


def public_names(mod):
    names = getattr(mod, "__all__", None)
    base = dir(mod)
    if names:
        extra = [n for n in base if inspect.ismodule(getattr(mod, n, None)) and not n.startswith("_")]
        return sorted(set(names) | set(extra))
    return base


if "--docs" in sys.argv:
    docs = {}
    for name in MODULES:
        try:
            mod = importlib.import_module(name)
        except Exception:
            continue
        entry = full_docs(mod, public_names(mod))
        if full_doc(mod):
            entry["__doc__"] = full_doc(mod)
        docs[name] = entry
    for name, cls in CLASSES.items():
        docs[name] = full_docs(cls)
    for dotted in DOTTED_CLASSES:
        mod_name, _, cls_name = dotted.rpartition(".")
        try:
            docs[dotted] = full_docs(getattr(importlib.import_module(mod_name), cls_name))
        except Exception:
            continue
    json.dump(docs, sys.stdout, separators=(",", ":"), ensure_ascii=False)
    sys.exit(0)

result = {"python": sys.version.split()[0], "modules": {}, "classes": {}}
for name in MODULES:
    try:
        mod = importlib.import_module(name)
    except Exception:
        continue
    result["modules"][name] = {"doc": doc(mod), "members": members(mod, public_names(mod))}
# modules re-exported under another name: `from fastapi import status` is starlette.status
ALIASES = {"fastapi.status": "starlette.status"}
for alias, real in ALIASES.items():
    if real in result["modules"]:
        result["modules"][alias] = result["modules"][real]
for name, cls in CLASSES.items():
    result["classes"][name] = members(cls)
for dotted in DOTTED_CLASSES:
    mod_name, _, cls_name = dotted.rpartition(".")
    try:
        cls = getattr(importlib.import_module(mod_name), cls_name)
    except Exception:
        continue
    own = members(cls)
    result["classes"][dotted] = sorted(own + instance_members(dotted, {m[0] for m in own}))

json.dump(result, sys.stdout, separators=(",", ":"), ensure_ascii=False)
