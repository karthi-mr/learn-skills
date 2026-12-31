"""Runs inside the sandbox (copied in as .tracer.py): executes main.py under sys.settrace and records, for every line
of main.py that runs, the call stack, each frame's variables, the lists/dicts/sets/objects they point to and the
output so far. The steps go to stdout as one JSON line after MARKER; the learner's own prints are captured, not shown.

Kept to the standard library and to what the sandbox allows; the server only parses the JSON.
"""
import io
import json
import os
import sys
import types

MARKER = sys.argv[1]
MAX_STEPS = int(sys.argv[2])
SCRIPT = "main.py"
SETUP = ".setup.py"      # optional: code run first, untraced (a notebook's earlier cells)
ROOT = os.getcwd()
_own: dict = {}


def own(filename):
    """The learner's file (main.py, utils.py, pkg/helpers.py) relative to the sandbox, or None for anything else."""
    if filename not in _own:
        path = os.path.abspath(os.path.join(ROOT, filename))
        rel = os.path.relpath(path, ROOT)
        ok = (path.startswith(ROOT + os.sep) and path.endswith(".py") and os.path.isfile(path)
              and not any(part.startswith(".") for part in rel.split(os.sep)))
        _own[filename] = rel.replace(os.sep, "/") if ok else None
    return _own[filename]
MAX_ITEMS = 40          # items shown per list/dict/set
MAX_OBJECTS = 60        # heap objects per step
MAX_TEXT = 80           # characters of a str / repr

out = io.StringIO()
real_stdout = sys.stdout
steps = []
stopped = None          # why recording stopped early
numbers = {}            # id(object) → 1, 2, 3… in order of first appearance, the same in every step
keep = []               # objects that got a number stay alive, so a new object never reuses an old one's id


class Done(Exception):
    pass


def short(s):
    return s if len(s) <= MAX_TEXT else s[: MAX_TEXT - 1] + "…"


# Library objects whose insides would only be noise: PyMongo's client, database, collection… BSON values show as text.
OPAQUE = {"pymongo", "bson", "gridfs"}
BSON = {"ObjectId", "Decimal128", "Int64", "Regex", "Timestamp"}
PRIMITIVE = (int, float, complex, bool, type(None))


def is_a(value, types_):
    """isinstance() without asking the value: Django's lazy objects (settings, request.user) load when their
    __class__ is read, and looking at a variable must not change the program."""
    return issubclass(type(value), types_)


def encode(value, heap, seen_order):
    """A value as {"p": repr} for primitives and strings, or {"r": id} pointing into heap."""
    if is_a(value, PRIMITIVE):
        return {"p": short(repr(value))}
    if is_a(value, str):
        return {"p": short(repr(value)), "s": 1}
    if is_a(value, (types.FunctionType, types.BuiltinFunctionType, types.MethodType)):
        return {"p": f"function {getattr(value, '__name__', '?')}", "f": 1}
    if is_a(value, type):
        return {"p": f"class {value.__name__}", "f": 1}
    if is_a(value, types.ModuleType):
        return {"p": f"module {value.__name__}", "f": 1}
    if type(value).__module__.partition(".")[0] in OPAQUE:
        return {"p": short(repr_safe(value)) if type(value).__name__ in BSON else type(value).__name__}
    if type(value).__module__ == "werkzeug.local":            # Flask's request, g, session…: they stand in for an object
        return {"p": short(repr_safe(value))}                 # that exists only during a request; "unbound" outside one
    if id(value) not in numbers:
        numbers[id(value)] = len(numbers) + 1
        keep.append(value)
    oid = numbers[id(value)]
    if oid not in heap:
        if len(heap) >= MAX_OBJECTS:
            return {"p": short(repr_safe(value))}
        heap[oid] = None                                   # placeholder: cycles point here instead of recursing
        seen_order.append(oid)
        heap[oid] = describe(value, heap, seen_order)
    return {"r": oid}


def repr_safe(value):
    try:
        return repr(value)
    except Exception:                                          # a learner's __repr__ can raise
        return f"<{type(value).__name__}>"


def describe(value, heap, seen_order):
    kind = type(value).__name__
    enc = lambda v: encode(v, heap, seen_order)  # noqa: E731
    if is_a(value, (list, tuple)):
        items = [enc(v) for v in list(value)[:MAX_ITEMS]]
        return {"type": kind, "items": items, "more": max(0, len(value) - MAX_ITEMS)}
    if is_a(value, (set, frozenset)):
        try:
            ordered = sorted(value)
        except Exception:                                      # mixed types, or a learner's __lt__ that raises
            ordered = list(value)
        return {"type": kind, "items": [enc(v) for v in ordered[:MAX_ITEMS]], "more": max(0, len(value) - MAX_ITEMS)}
    if is_a(value, dict):
        pairs = [[enc(k), enc(v)] for k, v in list(value.items())[:MAX_ITEMS]]
        return {"type": kind, "pairs": pairs, "more": max(0, len(value) - MAX_ITEMS)}
    try:
        attrs = getattr(value, "__dict__", None)
    except Exception:                                          # a stand-in object with nothing behind it yet
        attrs = None
    if is_a(attrs, dict) and not is_a(value, type):
        pairs = [[{"p": k, "s": 0}, enc(v)] for k, v in list(attrs.items())[:MAX_ITEMS]
                 if not k.startswith("__") and type(v).__name__ != "ModelState"]                # Django's bookkeeping
        return {"type": kind, "pairs": pairs, "obj": 1, "more": max(0, len(attrs) - MAX_ITEMS)}
    return {"type": kind, "text": short(repr_safe(value))}


def snapshot(frame, event, arg):
    stack = []
    f = frame
    while f is not None:
        if own(f.f_code.co_filename):
            stack.append(f)
        f = f.f_back
    stack.reverse()
    heap, order = {}, []
    frames = []
    for fr in stack:
        name = fr.f_code.co_name
        local_vars = fr.f_globals if name == "<module>" else fr.f_locals
        vars_ = []
        for k, v in list(local_vars.items()):
            if k.startswith("__") or k in {"MARKER"}:
                continue
            if name == "<module>" and is_a(v, types.ModuleType):
                continue                                      # imports: noise in the globals frame
            vars_.append([k, encode(v, heap, order)])
        file = own(fr.f_code.co_filename)
        label = ("Global frame" if file == SCRIPT else f"module {file}") if name == "<module>" else name
        frames.append({"name": label, "file": file, "line": fr.f_lineno, "vars": vars_})
    step = {
        "event": event,
        "line": frame.f_lineno,
        "file": own(frame.f_code.co_filename),
        "frames": frames,
        "heap": {str(oid): heap[oid] for oid in order},
        "out": len(out.getvalue()),
    }
    if event == "return" and frame.f_code.co_name != "<module>":
        step["ret"] = encode(arg, heap, order)
        step["heap"] = {str(oid): heap[oid] for oid in order}
    if event == "exception":
        exc_type, exc, _ = arg
        step["exc"] = f"{exc_type.__name__}: {exc}"
    return step


def tracer(frame, event, arg):
    global stopped
    if not own(frame.f_code.co_filename):
        return None                                           # don't step through the standard library
    if event in ("line", "return", "exception"):
        if len(steps) >= MAX_STEPS:
            stopped = f"Stopped after {MAX_STEPS} steps — the visualizer is for short programs."
            raise Done()
        steps.append(snapshot(frame, event, arg))
    return tracer


def main():
    global stopped
    code = open(SCRIPT, encoding="utf-8").read()
    error = None
    try:
        compiled = compile(code, SCRIPT, "exec")
    except SyntaxError as exc:
        error = f"SyntaxError: {exc.msg} (line {exc.lineno})"
        compiled = None
    sys.path.insert(0, ROOT)                                  # `import utils` finds the learner's other files
    # a real module, so that code looking itself up in sys.modules (Django's ROOT_URLCONF=__name__) finds the learner's
    program = types.ModuleType("__main__")
    program.__file__ = SCRIPT
    keep.append(sys.modules["__main__"])
    sys.modules["__main__"] = program
    g = program.__dict__
    if compiled is not None and os.path.exists(SETUP):
        sys.stdout = io.StringIO()                            # the earlier cells' output isn't part of this run
        try:
            exec(compile(open(SETUP, encoding="utf-8").read(), SETUP, "exec"), g)
        except BaseException as exc:                          # noqa: BLE001
            error = f"An earlier cell failed, so this one can't run: {type(exc).__name__}: {exc}"
            compiled = None
        finally:
            sys.stdout = real_stdout
    if compiled is not None:
        sys.stdout = out
        sys.settrace(tracer)
        try:
            exec(compiled, g)
        except Done:
            pass
        except SystemExit:
            pass
        except BaseException as exc:                          # noqa: BLE001 — the learner's error is the result
            error = f"{type(exc).__name__}: {exc}"
        finally:
            sys.settrace(None)
            sys.stdout = real_stdout
    payload = {"steps": steps, "stdout": out.getvalue()[-20000:], "error": error, "stopped": stopped}
    try:
        text = json.dumps(payload)
    except (TypeError, ValueError):
        text = json.dumps({"steps": [], "stdout": "", "error": "The program's values couldn't be shown.", "stopped": None})
    real_stdout.write(MARKER + text + "\n")
    real_stdout.flush()


main()
