"""Build frontend/src/lib/pythonCompletions.json — what the Python editors suggest after `import `, `math.`, `np.`,
`df.` … Run it with the backend's Python, so suggestions match what really runs in the sandbox:

    docker compose exec -T backend python - < scripts/make_python_completions.py > frontend/src/lib/pythonCompletions.json

Each module/class maps to its public members as [name, kind, signature, first line of the docstring], kind being
f(unction) c(lass) m(odule) v(alue) p(roperty/attribute).
"""
import importlib
import inspect
import json
import sys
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
    "fractions.Fraction",
]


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


def signature(obj):
    try:
        s = str(inspect.signature(obj))
    except (TypeError, ValueError):
        return ""
    s = s.replace("self, ", "").replace("(self)", "()").replace("(/, ", "(").replace("(/)", "()")
    return s if len(s) <= 72 else s[:69] + "…)"


def doc(obj):
    try:
        d = inspect.getdoc(obj) or ""
    except Exception:
        return ""
    line = next((x.strip() for x in d.splitlines() if x.strip()), "")
    return line if len(line) <= 100 else line[:97] + "…"


def members(obj, names=None):
    out = []
    for name in sorted(names if names is not None else dir(obj)):
        if name.startswith("_"):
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


result = {"python": sys.version.split()[0], "modules": {}, "classes": {}}
for name in MODULES:
    try:
        mod = importlib.import_module(name)
    except Exception:
        continue
    result["modules"][name] = {"doc": doc(mod), "members": members(mod, public_names(mod))}
for name, cls in CLASSES.items():
    result["classes"][name] = members(cls)
for dotted in DOTTED_CLASSES:
    mod_name, _, cls_name = dotted.rpartition(".")
    try:
        cls = getattr(importlib.import_module(mod_name), cls_name)
    except Exception:
        continue
    result["classes"][dotted] = members(cls)

json.dump(result, sys.stdout, separators=(",", ":"), ensure_ascii=False)
