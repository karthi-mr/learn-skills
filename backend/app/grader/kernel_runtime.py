"""The notebook kernel itself — this file runs INSIDE the sandbox (copied next to the learner's files as .kernel.py and
started by kernel.py's Kernel with `python -I .kernel.py <marker> <max-output>`). The server never imports it.

One long-lived interpreter, one namespace, like a Jupyter kernel. It reads JSON requests on stdin and answers on
stdout (each answer prefixed with the marker). Requests:

  run      sync the notebook's files, then run cells → outputs in order (stream text, rich display — tables, HTML,
           Markdown, images — results and Jupyter-style tracebacks), the variables and the working folder's files
  vars     the variables              inspect   a closer look at one variable
  complete Tab completion             doc       Shift+Tab help (signature and docstring)
  interrupt (handled by the reader thread) stop the running cell

IPython-style extras work in cells: line magics (%time, %timeit, %who, %whos, %pwd, %ls, %cd, %run, %env, %reset,
%history, %pip, %matplotlib, %lsmagic), cell magics (%%time, %%timeit, %%capture, %%writefile, %%bash, %%html,
%%markdown), shell commands (!ls, files = !ls) and help (len?, obj??). `display()`, `IPython.display` (HTML,
Markdown, Image, clear_output) and In / Out / _ are there too.
"""
# ruff: noqa: E402, E731, PLW0603, S102, S307, BLE001
import _thread
import ast
import base64
import builtins
import contextlib
import inspect
import io
import json
import keyword
import linecache
import os
import queue
import re
import shlex
import subprocess
import sys
import threading
import time
import timeit
import traceback
import types
import warnings

warnings.filterwarnings("ignore")
MARK = sys.argv[1]
MAX = int(sys.argv[2]) if len(sys.argv) > 2 else 6000
ROOT = os.path.realpath(os.getcwd())
sys.path.insert(0, ROOT)                    # `import helpers` finds helpers.py in the notebook's folder (-I left it out)
HIDDEN_TOP = {".kernel.py", ".mplconfig", "__pycache__", ".ipynb_checkpoints"}
sys.dont_write_bytecode = True              # no __pycache__ folders in the learner's files
MAX_TEXT = 200_000                          # files bigger than this aren't sent back to the browser
MAX_LISTED = 300

# answers go to a private copy of stdout; the real fds 1 and 2 point at /dev/null so that output from
# subprocesses can't get mixed into the protocol
_reply = os.fdopen(os.dup(1), "w", encoding="utf-8")
_null = os.open(os.devnull, os.O_WRONLY)
os.dup2(_null, 1)
os.dup2(_null, 2)
_requests_in = os.fdopen(os.dup(0), "r", encoding="utf-8")       # the requests; fd 0 itself → /dev/null, so
os.dup2(os.open(os.devnull, os.O_RDONLY), 0)                       # input() and subprocesses never read the protocol
sys.stdin = io.StringIO("")
sys.stdout = io.StringIO()
sys.stderr = io.StringIO()

try:
    import numpy as _np
    _np.set_printoptions(linewidth=100, threshold=200, edgeitems=4)
except Exception:
    pass
try:
    import pandas as _pd
    _pd.set_option("display.max_rows", 20)
    _pd.set_option("display.max_columns", 12)
    _pd.set_option("display.width", 110)
except Exception:
    pass

ns = {"__name__": "__main__", "__builtins__": builtins}
requests = queue.Queue()
inputs = queue.Queue()         # answers to input() from the browser
state = {"busy": False}
_progress = {"done": [], "rec": None, "stdin": False}   # the run so far, sent along when a cell asks for input
execution = [0]
history = [""]                 # In
results = {}                   # Out


def _reader():
    for line in _requests_in:
        try:
            msg = json.loads(line)
        except Exception:
            continue
        if msg.get("op") == "interrupt":
            if state["busy"]:
                _thread.interrupt_main()
        elif msg.get("op") == "input":
            inputs.put(msg)
        else:
            requests.put(msg)
    requests.put(None)


threading.Thread(target=_reader, daemon=True).start()


def _send(obj):
    _reply.write(MARK + json.dumps(obj) + "\n")
    _reply.flush()


# ------------------------------------------------------------------------------------------------ outputs
class Outputs:
    """The ordered outputs of the running cell: stream text (stdout / stderr), displays, the result, the error."""

    def __init__(self):
        self.items = []
        self.size = 0
        self.cut = False

    def stream(self, name, text):
        if not text or self.cut:
            return
        if self.size + len(text) > MAX:
            text = text[:max(0, MAX - self.size)] + f"\n… (output cut at {MAX:,} characters)\n"
            self.cut = True
        self.size += len(text)
        last = self.items[-1] if self.items else None
        if last and last["type"] == "stream" and last["name"] == name:
            last["text"] += text
        else:
            self.items.append({"type": "stream", "name": name, "text": text})

    def add(self, item):
        if len(self.items) < 60:
            self.items.append(item)

    def clear(self):
        self.items = [i for i in self.items if i["type"] == "error"]
        self.size = 0


class _Stream(io.TextIOBase):
    def __init__(self, name):
        self.name = name

    def writable(self):
        return True

    def write(self, text):
        out = _current[0]
        if out is not None:
            out.stream(self.name, str(text))
        return len(text)

    def flush(self):
        pass

    def isatty(self):
        return False


_current = [None]
_STDOUT, _STDERR = _Stream("stdout"), _Stream("stderr")


# rich display objects (IPython.display)
class HTML:
    def __init__(self, data="", url=None, filename=None):
        self.data = _load(data, filename)

    def _repr_html_(self):
        return self.data

    def __repr__(self):
        return "<IPython.core.display.HTML object>"


class Markdown:
    def __init__(self, data="", url=None, filename=None):
        self.data = _load(data, filename)

    def _repr_markdown_(self):
        return self.data

    def __repr__(self):
        return "<IPython.core.display.Markdown object>"


class Image:
    def __init__(self, data=None, url=None, filename=None, format=None, width=None, **kw):
        if filename or (isinstance(data, str) and os.path.isfile(data)):
            with open(filename or data, "rb") as f:
                data = f.read()
        self.data = data if isinstance(data, bytes) else b""
        self.width = width

    def _repr_png_(self):
        return self.data

    def __repr__(self):
        return "<IPython.core.display.Image object>"


class Code:
    def __init__(self, data="", language="python", filename=None):
        self.data = _load(data, filename)

    def __repr__(self):
        return self.data


def _load(data, filename):
    if filename:
        with open(filename, encoding="utf-8") as f:
            return f.read()
    return "" if data is None else str(data)


def _cell_text(v):
    if v is None:
        return None
    try:
        return " ".join(map(str, v)) if isinstance(v, (list, tuple)) else str(v)
    except Exception:
        return None


def _table(df, max_rows=20, max_cols=14):
    """A DataFrame → {columns, index, rows, shape, …} for the notebook's own table (no HTML from the kernel)."""
    rows, cols = df.shape
    trunc_rows = rows > max_rows
    trunc_cols = cols > max_cols
    part = df
    if trunc_cols:
        part = df.iloc[:, list(range(max_cols - 2)) + [cols - 2, cols - 1]]
    head = part.head(max_rows // 2) if trunc_rows else part
    tail = part.tail(5) if trunc_rows else None

    def fmt(v):
        try:
            if v is None:
                return "None"
            if isinstance(v, float):
                return "NaN" if v != v else f"{v:.6g}"
            if type(v).__module__ == "numpy" and hasattr(v, "dtype") and v.dtype.kind == "f":
                return "NaN" if v != v else f"{float(v):.6g}"
            text = str(v)
            return text if len(text) <= 80 else text[:79] + "…"
        except Exception:
            return "?"

    def body(frame):
        return [[fmt(x) for x in row] for row in frame.itertuples(index=False, name=None)]

    def idx(frame):
        return [fmt(i) if not isinstance(i, tuple) else ", ".join(map(fmt, i)) for i in frame.index]

    out_rows = body(head)
    out_index = idx(head)
    if tail is not None:
        out_rows.append(None)
        out_index.append("…")
        out_rows += body(tail)
        out_index += idx(tail)
    columns = [", ".join(map(str, c)) if isinstance(c, tuple) else str(c) for c in part.columns]
    dtypes = [str(t) for t in part.dtypes]
    gap = max_cols - 2 if trunc_cols else None
    return {"columns": columns, "dtypes": dtypes, "index": out_index, "rows": out_rows, "shape": [rows, cols],
            "index_name": None if df.index.name is None else str(df.index.name), "col_gap": gap}


def _figure_png(fig):
    buf = io.BytesIO()
    fig.savefig(buf, format="png", dpi=90, bbox_inches="tight", facecolor="white")
    return base64.b64encode(buf.getvalue()).decode("ascii")


def _mime(value):
    """A value → what the notebook shows: {text, html?, markdown?, png?, table?}."""
    mod, kind = type(value).__module__, type(value).__name__
    item = {}
    try:
        if mod.startswith("matplotlib") and kind == "Figure":
            item["png"] = _figure_png(value)
            plt = sys.modules.get("matplotlib.pyplot")
            if plt is not None:
                plt.close(value)
            return item
        if mod.startswith("pandas") and kind == "DataFrame":
            item["table"] = _table(value)
        elif hasattr(value, "_repr_png_") and not isinstance(value, type):
            png = value._repr_png_()
            if png:
                item["png"] = base64.b64encode(png).decode("ascii") if isinstance(png, bytes) else str(png)
                if isinstance(value, Image) and value.width:
                    item["width"] = int(value.width)
        elif hasattr(value, "_repr_markdown_") and not isinstance(value, type):
            item["markdown"] = str(value._repr_markdown_())[:MAX * 4]
        elif hasattr(value, "_repr_html_") and not isinstance(value, type):
            html = value._repr_html_()
            if html:
                item["html"] = str(html)[:200_000]
    except Exception:
        pass
    if not item or "table" in item or "html" in item:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                is_np_scalar = mod == "numpy" and getattr(value, "shape", None) == ()
                item["text"] = (str(value) if is_np_scalar else repr(value))[:MAX]
        except Exception as exc:
            item["text"] = f"<repr failed: {type(exc).__name__}: {exc}>"
    return item


def display(*objs, raw=False, clear=False, **kw):
    """Show values in the cell's output, like Jupyter's display()."""
    out = _current[0]
    if out is None:
        return
    if clear:
        out.clear()
    for obj in objs:
        out.add({"type": "display", **_mime(obj)})


def clear_output(wait=False):
    if _current[0] is not None:
        _current[0].clear()


def _input(prompt="", password=False):
    """input(), like Jupyter's: the cell pauses, the browser shows a box under it, and the answer comes back here.
    (Not while the cells above are replayed quietly — nobody would see the box.)"""
    prompt = "" if prompt is None else str(prompt)
    out = _current[0]
    rec = _progress["rec"]
    if out is None or rec is None or not _progress["stdin"]:
        raise RuntimeError("input() can't ask for a value here (the cells above are being replayed) — run this cell "
                           "on its own to answer it")
    while not inputs.empty():                       # an answer left over from a cancelled prompt
        inputs.get_nowait()
    _send({"input_request": {"prompt": prompt[:500], "password": bool(password)}, "done": _progress["done"],
           "current": {"id": rec["id"], "count": rec["count"], "outputs": list(out.items)}})
    while True:                                     # short waits, so Stop (KeyboardInterrupt) gets through
        try:
            msg = inputs.get(timeout=0.2)
            break
        except queue.Empty:
            continue
    if msg.get("cancel"):
        raise KeyboardInterrupt("input cancelled")
    value = str(msg.get("value", ""))[:10_000]
    out.stream("stdout", prompt + ("" if password else value) + "\n")
    return value


def _getpass(prompt="Password: ", stream=None):
    return _input(prompt, password=True)


builtins.display = display
builtins.input = _input
try:
    import getpass as _getpass_mod
    _getpass_mod.getpass = _getpass
except Exception:
    pass

# `from IPython.display import display, HTML` works without IPython
_ip = types.ModuleType("IPython")
_ipd = types.ModuleType("IPython.display")
for _n, _v in {"display": display, "HTML": HTML, "Markdown": Markdown, "Image": Image, "Code": Code,
               "clear_output": clear_output}.items():
    setattr(_ipd, _n, _v)
_ip.display = _ipd
_ip.get_ipython = lambda: None
sys.modules.setdefault("IPython", _ip)
sys.modules.setdefault("IPython.display", _ipd)


def _figures():
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None:
        return []
    images = []
    try:
        for num in plt.get_fignums()[:4]:
            images.append(_figure_png(plt.figure(num)))
    except Exception:
        pass
    finally:
        with contextlib.suppress(Exception):
            plt.close("all")
    return images


def _patch_show():
    """plt.show() puts the figures into the output where it's called (so text and charts stay in order)."""
    plt = sys.modules.get("matplotlib.pyplot")
    if plt is None or getattr(plt.show, "_skillforge", False):
        return

    def show(*a, **k):
        for png in _figures():
            display_png(png)
    show._skillforge = True
    plt.show = show


def display_png(png):
    if _current[0] is not None:
        _current[0].add({"type": "display", "png": png})


# ---------------------------------------------------------------------------------------------- tracebacks
def _where(filename, lineno):
    m = re.match(r"<cell (\d+)>$", filename)
    if m:
        return f"Cell In[{m.group(1)}], line {lineno}"
    path = os.path.realpath(filename) if os.path.isabs(filename) else filename
    if path.startswith(ROOT + os.sep):
        path = path[len(ROOT) + 1:]
    return f"File {path}:{lineno}"


def _context(filename, lineno, before=2, after=1):
    lines = linecache.getlines(filename)
    if not lines:
        return []
    out = []
    width = len(str(min(len(lines), lineno + after)))
    for n in range(max(1, lineno - before), min(len(lines), lineno + after) + 1):
        arrow = "----> " if n == lineno else "      "
        out.append(f"{arrow}{str(n).rjust(width)} {lines[n - 1].rstrip()}")
    return out


def _is_kernel(filename):
    return filename == __file__ or filename.endswith(os.sep + ".kernel.py") or filename.endswith(os.sep + "ast.py")


def _format_error(exc):
    """→ (ename, evalue, Jupyter-style traceback text, short one-liner)."""
    ename, evalue = type(exc).__name__, str(exc)
    if isinstance(exc, KeyboardInterrupt):
        return ename, "", "KeyboardInterrupt: the run was stopped", "KeyboardInterrupt: the run was stopped"
    syntax_in_cell = isinstance(exc, SyntaxError) and (exc.filename or "").startswith("<cell ")
    head = ["-" * 75, f"{ename:<42}Traceback (most recent call last)"]
    frames = [f for f in traceback.extract_tb(exc.__traceback__) if not _is_kernel(f.filename)
              ]
    body = []
    shown = frames[-8:]
    if len(frames) > len(shown):
        body.append(f"    [… {len(frames) - len(shown)} more frames]")
    for f in shown:
        ours = f.filename.startswith("<cell ") or os.path.realpath(f.filename).startswith(ROOT + os.sep)
        where = _where(f.filename, f.lineno)
        body.append(where + ("" if f.name == "<module>" else f", in {f.name}()"))
        if ours:
            body += _context(f.filename, f.lineno)
        elif f.line:
            body.append(f"----> {f.line}")
        body.append("")
    tail = []
    if isinstance(exc, SyntaxError):
        frames = frames or [None]
        loc = _where(exc.filename or "", exc.lineno or 1)
        tail.append(f"  {loc}")
        if exc.text:
            tail.append("    " + exc.text.rstrip("\n").lstrip())
            if exc.offset:
                pad = len(exc.text.rstrip("\n")) - len(exc.text.rstrip("\n").lstrip())
                tail.append("    " + " " * max(0, exc.offset - 1 - pad) + "^")
        evalue = exc.msg
    tail.append(f"{ename}: {evalue}" if evalue else ename)
    text = "\n".join(tail if syntax_in_cell else (head + [""] + body if body else head + [""]) + tail)
    line = None
    for f in reversed(frames):
        if f is not None and f.filename.startswith("<cell "):
            line = f.lineno
            break
    if isinstance(exc, SyntaxError) and (exc.filename or "").startswith("<cell "):
        line = exc.lineno
    short = f"{ename}{f' (line {line})' if line else ''}: {evalue}"
    return ename, evalue, text[-12000:], short[:2000]


# ------------------------------------------------------------------------------------------------- magics
class UsageError(Exception):
    pass


def _expand(cmd):
    """!echo {x} $name — Python values in shell commands, like IPython."""
    def braces(m):
        try:
            return str(eval(m.group(1), ns))
        except Exception:
            return m.group(0)
    cmd = re.sub(r"(?<!\{)\{([^{}]+)\}(?!\})", braces, cmd)
    return re.sub(r"(?<![\\$])\$([A-Za-z_]\w*)", lambda m: str(ns[m.group(1)]) if m.group(1) in ns else m.group(0), cmd)


class SList(list):
    """The lines a `files = !ls` command printed."""

    @property
    def s(self):
        return " ".join(self)

    @property
    def n(self):
        return "\n".join(self)


def _sh(cmd, capture=False):
    cmd = _expand(cmd)
    try:
        proc = subprocess.run(["bash", "-c", cmd], capture_output=True, text=True, timeout=60, stdin=subprocess.DEVNULL)
    except subprocess.TimeoutExpired:
        print("⏱️ The command took more than 60 seconds and was stopped.", file=sys.stderr)
        return SList() if capture else None
    if capture:
        return SList(proc.stdout.splitlines())
    if proc.stdout:
        sys.stdout.write(proc.stdout)
    if proc.stderr:
        sys.stderr.write(proc.stderr)
    return None


def _fmt_time(sec):
    for unit, scale in (("s", 1), ("ms", 1e3), ("µs", 1e6), ("ns", 1e9)):
        if sec * scale >= 1 or unit == "ns":
            return f"{sec * scale:.3g} {unit}"
    return f"{sec:.3g} s"


def _timed(src, run):
    cpu0, t0 = time.process_time(), time.perf_counter()
    try:
        return run(src)
    finally:
        cpu, wall = time.process_time() - cpu0, time.perf_counter() - t0
        print(f"CPU times: total: {_fmt_time(cpu)}\nWall time: {_fmt_time(wall)}")


def _timeit(stmt, args, setup="pass"):
    opts = re.findall(r"-([nr])\s*(\d+)", args)
    quiet = "-q" in args.split()
    number = repeat = None
    for k, v in opts:
        if k == "n":
            number = int(v)
        else:
            repeat = int(v)
    timer = timeit.Timer(stmt, setup=setup, globals=ns)
    repeat = min(repeat or 7, 20)
    if number is None:
        number = 1
        while True:
            t = timer.timeit(number)
            if t >= 0.2 or number >= 10_000_000:
                break
            number *= 10
        number = max(1, number)
    budget = time.perf_counter() + 8
    runs = []
    for _ in range(repeat):
        runs.append(timer.timeit(number) / number)
        if time.perf_counter() > budget:
            break
    mean = sum(runs) / len(runs)
    std = (sum((r - mean) ** 2 for r in runs) / len(runs)) ** 0.5
    if not quiet:
        print(f"{_fmt_time(mean)} ± {_fmt_time(std)} per loop (mean ± std. dev. of {len(runs)} run{'s' if len(runs) > 1 else ''}, "
              f"{number:,} loop{'s' if number > 1 else ''} each)")


def _user_vars():
    return {k: v for k, v in ns.items() if not k.startswith("_") and k not in HIDDEN and not isinstance(v, types.ModuleType)}


def _inside_root(path):
    real = os.path.realpath(path)
    return real == ROOT or real.startswith(ROOT + os.sep)


LINE_MAGICS = ["cd", "env", "history", "load_ext", "ls", "lsmagic", "matplotlib", "pip", "conda", "pwd", "reset", "run",
               "time", "timeit", "who", "whos", "who_ls", "autoreload", "config", "precision", "xmode", "pinfo"]
CELL_MAGICS = ["bash", "sh", "capture", "html", "HTML", "markdown", "script", "time", "timeit", "writefile"]


def _line_magic(name, args):
    args = args.strip()
    if name == "time":
        return _timed(args, lambda src: _run_source(src, f"<cell {execution[0]}>", show=False))
    if name == "timeit":
        stmt = re.sub(r"(^|\s)-[nr]\s*\d+|(^|\s)-q\b", " ", args).strip()
        _timeit(stmt or "pass", args)
        return None
    if name in ("who", "who_ls"):
        names = sorted(_user_vars())
        if name == "who_ls":
            return names
        print("  ".join(names) if names else "Interactive namespace is empty.")
        return None
    if name == "whos":
        rows = [(k, type(v).__name__, " ".join(_summary(v)["value"].split())[:60]) for k, v in sorted(_user_vars().items())]
        if not rows:
            print("Interactive namespace is empty.")
            return None
        w1 = max(8, *(len(r[0]) for r in rows))
        w2 = max(4, *(len(r[1]) for r in rows))
        print(f"{'Variable':<{w1}}   {'Type':<{w2}}   Data/Info")
        print("-" * (w1 + w2 + 20))
        for r in rows:
            print(f"{r[0]:<{w1}}   {r[1]:<{w2}}   {r[2]}")
        return None
    if name == "pwd":
        here = os.getcwd()
        return "~/notebook" + here[len(ROOT):] if _inside_root(here) else here
    if name == "ls":
        _sh("ls " + (args or ""))
        return None
    if name == "cd":
        target = os.path.join(os.getcwd(), os.path.expanduser(args)) if args else ROOT
        if not args or args == "~":
            target = ROOT
        if not os.path.isdir(target):
            raise UsageError(f"cd: no such folder: {args}")
        if not _inside_root(target):
            raise UsageError("cd: you can move around inside the notebook's folder only")
        os.chdir(target)
        print("~/notebook" + os.getcwd()[len(ROOT):])
        return None
    if name == "run":
        parts = shlex.split(args)
        if not parts:
            raise UsageError("%run needs a file, e.g. %run helpers.py")
        path = parts[0]
        if not os.path.isfile(path):
            raise UsageError(f"%run: no such file: {path}")
        old_argv = sys.argv
        sys.argv = parts
        try:
            code = compile(open(path, encoding="utf-8").read(), os.path.realpath(path), "exec")
            scope = {"__name__": "__main__", "__file__": path, "__builtins__": builtins}
            exec(code, scope)
        finally:
            sys.argv = old_argv
        ns.update({k: v for k, v in scope.items() if not k.startswith("__")})
        return None
    if name == "env":
        if not args:
            return {k: v for k, v in os.environ.items() if k in ("HOME", "PATH", "LANG", "MPLBACKEND", "TZ") or not k.isupper()}
        if "=" in args or " " in args:
            k, _, v = args.replace(" ", "=", 1).partition("=")
            os.environ[k.strip()] = v.strip()
            print(f"env: {k.strip()}={v.strip()}")
            return None
        return os.environ.get(args)
    if name == "reset":
        for k in list(_user_vars()):
            del ns[k]
        print("Every variable was deleted (the kernel keeps running).")
        return None
    if name == "history":
        n = int(args.split()[-1]) if args.split() and args.split()[-1].isdigit() else None
        items = list(enumerate(history))[1:]
        for i, src in items[-n:] if n else items:
            print(f"{i}: {src}" if "-n" in args else src)
        return None
    if name in ("pip", "conda"):
        print("Installing packages isn't possible here — the sandbox has no internet. numpy, pandas, matplotlib, seaborn, "
              "scipy and the standard library are already installed.")
        return None
    if name in ("matplotlib", "config", "load_ext", "autoreload", "xmode", "precision"):
        if name == "matplotlib":
            print("Charts are shown inline (the inline backend is always on).") if args not in ("inline", "") else None
        elif name == "autoreload":
            print("Edited .py files of the notebook are reloaded automatically when you run a cell.")
        return None
    if name == "lsmagic":
        print("Line magics:  " + "  ".join("%" + m for m in sorted(LINE_MAGICS)))
        print("Cell magics:  " + "  ".join("%%" + m for m in sorted(CELL_MAGICS)))
        print("Also:  !command (shell), name? and name?? (help)")
        return None
    if name == "pinfo":
        _help(args, False)
        return None
    raise UsageError(f"Line magic function `%{name}` not found — %lsmagic lists the ones that work here.")


def _cell_magic(name, args, body, fname):
    args = args.strip()
    if name == "time":
        return _timed(body, lambda src: _run_source(src, fname, show=True))
    if name == "timeit":
        setup = "pass"
        if args and not args.startswith("-"):
            setup = args
        _timeit(body, args if args.startswith("-") else "", setup=setup)
        return None
    if name == "writefile":
        parts = shlex.split(args)
        append = "-a" in parts or "--append" in parts
        target = [p for p in parts if not p.startswith("-")]
        if not target:
            raise UsageError("%%writefile needs a file name, e.g. %%writefile helpers.py")
        path = target[0]
        if not _inside_root(os.path.join(os.getcwd(), path)) or os.path.basename(path) == "kernel.py":
            raise UsageError("%%writefile: write inside the notebook's folder")
        if os.path.dirname(path):
            os.makedirs(os.path.dirname(path), exist_ok=True)
        existed = os.path.exists(path)
        with open(path, "a" if append else "w", encoding="utf-8") as f:
            f.write(body if body.endswith("\n") or not body else body + "\n")
        print(f"{'Appended to' if append else 'Overwriting' if existed else 'Writing'} {path}")
        _forget_module(os.path.relpath(os.path.realpath(path), ROOT))
        return None
    if name in ("bash", "sh") or (name == "script" and args.split()[:1] in (["bash"], ["sh"])):
        _sh(body)
        return None
    if name in ("html", "HTML"):
        display(HTML(body))
        return None
    if name == "markdown":
        display(Markdown(body))
        return None
    if name == "capture":
        target = args.split()[0] if args.split() else None
        saved = _current[0]
        captured = Outputs()
        _current[0] = captured
        try:
            _run_source(body, fname, show=False)
        finally:
            _current[0] = saved
        if target:
            ns[target] = CapturedIO(captured.items)
        return None
    raise UsageError(f"Cell magic `%%{name}` not found — %lsmagic lists the ones that work here.")


class CapturedIO:
    """What %%capture caught: .stdout, .stderr, .outputs, and .show() to display it."""

    def __init__(self, items):
        self.outputs = items

    @property
    def stdout(self):
        return "".join(i["text"] for i in self.outputs if i["type"] == "stream" and i["name"] == "stdout")

    @property
    def stderr(self):
        return "".join(i["text"] for i in self.outputs if i["type"] == "stream" and i["name"] == "stderr")

    def show(self):
        for i in self.outputs:
            if i["type"] == "stream":
                _current[0].stream(i["name"], i["text"])
            else:
                _current[0].add(i)

    def __call__(self):
        self.show()

    def __repr__(self):
        return f"<CapturedIO: {len(self.outputs)} output(s)>"


def _resolve(dotted):
    """'df.groupby' → the object, by looking names and attributes up (nothing is called)."""
    parts = dotted.split(".")
    if parts[0] in ns:
        obj = ns[parts[0]]
    elif hasattr(builtins, parts[0]):
        obj = getattr(builtins, parts[0])
    elif parts[0] in sys.modules:
        obj = sys.modules[parts[0]]
    else:
        raise NameError(parts[0])
    for p in parts[1:]:
        obj = getattr(obj, p)
    return obj


def _signature(obj):
    try:
        return f"{getattr(obj, '__name__', '')}{inspect.signature(obj)}"
    except (TypeError, ValueError):
        return None


def _doc_info(dotted, detail=False):
    obj = _resolve(dotted)
    info = {"name": dotted, "type": type(obj).__name__}
    sig = _signature(obj) if callable(obj) else None
    if sig:
        info["signature"] = sig
    if not callable(obj) or isinstance(obj, (int, float, str, list, dict, tuple, set)):
        info["value"] = " ".join(_summary(obj)["value"].split())[:300]
    doc = inspect.getdoc(obj) if (callable(obj) or isinstance(obj, types.ModuleType)) else None
    if doc:
        info["doc"] = doc[:20000]
    if detail:
        with contextlib.suppress(Exception):
            info["source"] = inspect.getsource(obj)[:8000]
    with contextlib.suppress(Exception):
        f = inspect.getsourcefile(obj)
        if f:
            info["file"] = f[len(ROOT) + 1:] if f.startswith(ROOT + os.sep) else f
    return info


def _help(dotted, detail):
    try:
        info = _doc_info(dotted.strip(), detail)
    except Exception:
        print(f"Object `{dotted.strip()}` not found.")
        return
    lines = []
    if info.get("signature"):
        lines.append(f"Signature: {info['signature']}")
    lines.append(f"Type:      {info['type']}")
    if info.get("value"):
        lines.append(f"Value:     {info['value']}")
    if info.get("file"):
        lines.append(f"File:      {info['file']}")
    if detail and info.get("source"):
        lines.append("Source:\n" + info["source"])
    elif info.get("doc"):
        lines.append("Docstring:\n" + info["doc"])
    _current[0].add({"type": "display", "help": True, "text": "\n".join(lines)})


# lines IPython would treat specially (only looked at when the cell isn't valid Python)
_SHELL = re.compile(r"^(\s*)(?:([A-Za-z_][\w.]*)\s*=\s*)?!(?!=)(.*)$")
_LINE = re.compile(r"^(\s*)(?:([A-Za-z_][\w.]*)\s*=\s*)?%([A-Za-z_]\w*)(.*)$")
_HELP = re.compile(r"^(\s*)(\?{1,2})?([A-Za-z_][\w.]*)(\?{1,2})?\s*$")


def _transform(src):
    out = []
    for line in src.split("\n"):
        m = _SHELL.match(line)
        if m:
            target = f"{m.group(2)} = " if m.group(2) else ""
            out.append(f"{m.group(1)}{target}_sk_sh({m.group(3).strip()!r}, capture={bool(m.group(2))})")
            continue
        m = _LINE.match(line)
        if m:
            target = f"{m.group(2)} = " if m.group(2) else ""
            out.append(f"{m.group(1)}{target}_sk_magic({m.group(3)!r}, {m.group(4)!r})")
            continue
        m = _HELP.match(line)
        if m and (m.group(2) or m.group(4)) and not (m.group(2) and m.group(4)):
            marks = m.group(2) or m.group(4)
            out.append(f"{m.group(1)}_sk_help({m.group(3)!r}, {len(marks) == 2})")
            continue
        out.append(line)
    return "\n".join(out)


builtins._sk_sh = _sh
builtins._sk_magic = _line_magic
builtins._sk_help = _help


# ------------------------------------------------------------------------------------------------ running
def _run_source(src, fname, show=True):
    """Run code in the namespace; the last expression's value is returned (and shown when `show`)."""
    try:
        tree = ast.parse(src, filename=fname)
    except SyntaxError:
        transformed = _transform(src)
        if transformed == src:
            raise
        tree = ast.parse(transformed, filename=fname)
    last = None
    if tree.body and isinstance(tree.body[-1], ast.Expr):
        last = ast.Expression(tree.body.pop().value)
    exec(compile(tree, fname, "exec"), ns)
    value = eval(compile(last, fname, "eval"), ns) if last is not None else None
    if show and value is not None and not _is_plot(value):
        _show_result(value)
    return value


def _show_result(value):
    count = execution[0]
    _current[0].add({"type": "result", "count": count, **_mime(value)})
    results[count] = value
    ns["___"], ns["__"], ns["_"] = ns.get("__"), ns.get("_"), value


def _is_plot(v):
    mod = type(v).__module__
    if mod.startswith("matplotlib") and type(v).__name__ == "Figure":
        return False
    return mod.startswith(("matplotlib", "seaborn")) or (
        isinstance(v, (list, tuple)) and len(v) > 0 and all(type(x).__module__.startswith("matplotlib") for x in v))


def _run_cell(cell):
    execution[0] += 1
    n = execution[0]
    src = cell.get("code") or ""
    history.append(src)
    fname = f"<cell {n}>"
    linecache.cache[fname] = (len(src), None, src.splitlines(True), fname)     # for tracebacks and inspect
    out = Outputs()
    rec = {"id": cell.get("id"), "count": n, "error": None}
    _progress["rec"] = rec
    t0 = time.perf_counter()
    _current[0] = out
    _patch_show()
    try:
        with contextlib.redirect_stdout(_STDOUT), contextlib.redirect_stderr(_STDERR):
            state["busy"] = True
            try:
                first = src.lstrip("\n").split("\n", 1)
                m = re.match(r"^%%([A-Za-z_]\w*)(.*)$", first[0].strip())
                if m:
                    value = _cell_magic(m.group(1), m.group(2), first[1] if len(first) > 1 else "", fname)
                    if value is not None and not _is_plot(value):
                        _show_result(value)
                else:
                    _run_source(src, fname, show=True)
            finally:
                state["busy"] = False
            _patch_show()
    except BaseException as exc:
        state["busy"] = False
        if isinstance(exc, UsageError):
            ename, evalue, text, short = "UsageError", str(exc), f"UsageError: {exc}", f"UsageError: {exc}"
        else:
            ename, evalue, text, short = _format_error(exc)
        out.add({"type": "error", "ename": ename, "evalue": evalue, "traceback": text})
        rec["error"] = short
        rec["interrupted"] = isinstance(exc, KeyboardInterrupt)
    finally:
        _current[0] = None
    rec["ms"] = round((time.perf_counter() - t0) * 1000)
    with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
        for png in _figures():
            out.add({"type": "display", "png": png})
    ns["Out"] = results
    # the classic fields (lessons' notebooks read these) and the ordered outputs (the playground notebook)
    rec["outputs"] = out.items
    rec["stdout"] = "".join(i["text"] for i in out.items if i["type"] == "stream")[-MAX:]
    res = next((i for i in out.items if i["type"] == "result"), None)
    rec["display"] = res.get("text") if res else None
    rec["images"] = [i["png"] for i in out.items if i.get("png")]
    return rec


ns["In"] = history
ns["Out"] = results
HIDDEN = {"In", "Out", "exit", "quit", "get_ipython", "display"}


def _summary(v):
    t = type(v)
    kind = t.__name__
    mod = t.__module__
    size = ""
    try:
        if mod.startswith("pandas") and kind == "DataFrame":
            size = f"{v.shape[0]:,} × {v.shape[1]}"
        elif mod.startswith("pandas") and kind == "Series":
            size = f"{len(v):,} · {v.dtype}"
        elif mod.startswith("numpy") and hasattr(v, "shape") and getattr(v, "shape", ()) != ():
            size = " × ".join(str(n) for n in v.shape) + f" · {v.dtype}"
        elif isinstance(v, (list, tuple, dict, set, frozenset, str, bytes)):
            size = f"{len(v):,}"
    except Exception:
        pass
    if isinstance(v, types.FunctionType):
        kind = "function"
        value = f"{v.__name__}(…)"
    elif isinstance(v, type):
        kind = "class"
        value = v.__name__
    else:
        try:
            with contextlib.redirect_stdout(io.StringIO()):
                value = repr(v) if not (mod.startswith("pandas") and kind == "DataFrame") else ", ".join(map(str, list(v.columns)[:8]))
        except Exception as exc:
            value = f"<repr failed: {type(exc).__name__}>"
    value = " ".join(value.split())
    return {"type": kind, "size": size, "value": value[:120]}


def _vars():
    out = []
    for name, v in list(ns.items()):
        if name.startswith("_") or name in HIDDEN or isinstance(v, types.ModuleType):
            continue
        out.append({"name": name, **_summary(v)})
        if len(out) >= 200:
            break
    return out


def _inspect(name):
    if name not in ns:
        return {"error": f"There's no variable called {name} any more — run the notebook again."}
    v = ns[name]
    s = _summary(v)
    try:
        with contextlib.redirect_stdout(io.StringIO()):
            mod, kind = type(v).__module__, type(v).__name__
            if mod.startswith("pandas") and kind == "DataFrame":
                dtypes = "\n".join(f"  {c}: {t}" for c, t in list(v.dtypes.astype(str).items())[:40])
                text = v.head(15).to_string() + f"\n\n{v.shape[0]:,} rows × {v.shape[1]} columns\n\nColumns:\n{dtypes}"
            elif mod.startswith("pandas") and kind == "Series":
                text = v.head(20).to_string() + f"\n\nlength {len(v):,} · dtype {v.dtype}"
            else:
                text = repr(v)
    except Exception as exc:
        text = f"Couldn't show it: {type(exc).__name__}: {exc}"
    return {"name": name, **s, "text": text[:8000]}


# ---------------------------------------------------------------------------------------------- completion
def _kind(v):
    if isinstance(v, types.ModuleType):
        return "namespace"
    if isinstance(v, type):
        return "class"
    if callable(v):
        return "function" if not inspect.ismethod(v) and not inspect.ismethoddescriptor(v) else "method"
    return "variable"


def _complete(code, pos):
    before = code[:pos]
    line = before.split("\n")[-1]
    opts = []
    # a key: d["  df['
    m = re.search(r"([A-Za-z_][\w.]*)\[\s*(['\"])([^'\"]*)$", line)
    if m:
        try:
            obj = _resolve(m.group(1))
            keys = list(obj.columns) if hasattr(obj, "columns") else list(obj.keys()) if hasattr(obj, "keys") else []
            prefix = m.group(3)
            opts = [{"label": str(k), "type": "property", "detail": "key"} for k in keys[:500] if isinstance(k, str) and k.startswith(prefix)]
            return {"from": pos - len(prefix), "options": opts[:200]}
        except Exception:
            return None
    # a file name in a string: open("da  pd.read_csv('data/sa
    m = re.search(r"(['\"])([\w./-]*)$", line)
    if m and line.count(m.group(1)) % 2 == 1:
        typed = m.group(2)
        folder, _, prefix = typed.rpartition("/")
        try:
            base = os.path.join(os.getcwd(), folder) if folder else os.getcwd()
            if not _inside_root(base):
                return None
            for e in sorted(os.listdir(base)):
                if e.startswith(".") or e in HIDDEN_TOP or not e.startswith(prefix):
                    continue
                is_dir = os.path.isdir(os.path.join(base, e))
                opts.append({"label": e + ("/" if is_dir else ""), "type": "text", "detail": "folder" if is_dir else "file"})
        except OSError:
            return None
        return {"from": pos - len(prefix), "options": opts[:200]} if opts else None
    # an attribute: np.ar  df.gro  text.up
    m = re.search(r"([A-Za-z_][\w]*(?:\.[A-Za-z_]\w*)*)\.(\w*)$", line)
    if m:
        try:
            obj = _resolve(m.group(1))
        except Exception:
            return None
        prefix = m.group(2)
        names = [n for n in dir(obj) if n.startswith(prefix) and (prefix.startswith("_") or not n.startswith("_"))]
        for n in names[:300]:
            try:
                v = inspect.getattr_static(obj, n)
                kind = "method" if callable(v) or isinstance(v, (staticmethod, classmethod)) else "property"
                if isinstance(v, types.ModuleType):
                    kind = "namespace"
            except Exception:
                kind = "property"
            opts.append({"label": n, "type": kind})
        return {"from": pos - len(prefix), "options": opts}
    m = re.search(r"([A-Za-z_]\w*)$", line)
    if not m:
        return None
    prefix = m.group(1)
    seen = set()
    for n, v in list(ns.items()):
        if n.startswith(prefix) and not n.startswith("__") and n not in HIDDEN:
            seen.add(n)
            opts.append({"label": n, "type": _kind(v), "detail": type(v).__name__, "boost": 2})
    for n in dir(builtins):
        if n.startswith(prefix) and not n.startswith("_") and n not in seen:
            opts.append({"label": n, "type": _kind(getattr(builtins, n)), "detail": "builtin"})
    for n in keyword.kwlist:
        if n.startswith(prefix):
            opts.append({"label": n, "type": "keyword"})
    return {"from": pos - len(prefix), "options": opts[:200]} if opts else None


def _doc_at(code, pos):
    """Shift+Tab: the dotted name at (or just before) the cursor — or the function whose ( we're in."""
    before, after = code[:pos], code[pos:]
    m1 = re.search(r"[A-Za-z_][\w.]*$", before)
    m2 = re.match(r"[\w]*", after)
    name = (m1.group(0) if m1 else "") + (m2.group(0) if m2 else "")
    if not name:
        depth = 0
        for i in range(len(before) - 1, -1, -1):
            ch = before[i]
            if ch == ")":
                depth += 1
            elif ch == "(":
                if depth == 0:
                    m = re.search(r"[A-Za-z_][\w.]*$", before[:i])
                    name = m.group(0) if m else ""
                    break
                depth -= 1
    name = name.strip(".")
    if not name:
        return {"error": "Put the cursor on a name (or inside a call) first."}
    try:
        return _doc_info(name)
    except Exception:
        return {"error": f"{name} isn't defined in the kernel — run the cell that defines it first."}


# -------------------------------------------------------------------------------------------- the files
# The browser keeps the notebook's files (they're saved with it). Before each run it sends them all: `sync` writes
# the ones that changed and removes the ones it deleted; after the run the folder is listed back, with the text of
# files that cells created or changed — so files written by code (df.to_csv("out.csv")) show up in the explorer.
_reported = {}            # path → (mtime_ns, size) as last sent to (or received from) the browser
_known_dirs = set()


def _safe(path, write=False):
    p = str(path or "").strip().replace("\\", "/")
    parts = p.split("/")
    if (not p or p.startswith("/") or any(x in ("", ".", "..") or x.startswith(".") for x in parts) or len(p) > 200
            or parts[0] in HIDDEN_TOP or (write and parts[0] == "data") or "__pycache__" in parts):
        raise ValueError(f"{p or '(empty)'}: not a file of the notebook")
    full = os.path.join(ROOT, p)
    if not _inside_root(os.path.dirname(full)) or os.path.islink(full):
        raise ValueError(f"{p}: not a file of the notebook")
    return p, full


def _module_of(rel):
    if not rel.endswith(".py"):
        return None
    mod = rel[:-3].replace("/", ".")
    return mod[:-9] if mod.endswith(".__init__") else mod


def _forget_module(rel):
    """An edited .py file is imported fresh by the next `import` (no stale copy in sys.modules)."""
    mod = _module_of(rel)
    if mod:
        for name in [m for m in sys.modules if m == mod or m.startswith(mod + ".")]:
            sys.modules.pop(name, None)
        import importlib
        importlib.invalidate_caches()


def _stat(full):
    st = os.stat(full)
    return (st.st_mtime_ns, st.st_size)


def _sync(files, dirs):
    problems = []
    wanted = set()
    for f in files or []:
        try:
            rel, full = _safe(f.get("path"), write=True)
        except ValueError as e:
            problems.append(str(e))
            continue
        wanted.add(rel)
        if f.get("keep"):
            continue
        if f.get("encoding") == "base64":
            data = base64.b64decode(f.get("content") or "")
        else:
            data = str(f.get("content") or "").encode("utf-8")
        try:
            if os.path.isfile(full):
                with open(full, "rb") as fh:
                    if fh.read() == data:
                        _reported[rel] = _stat(full)
                        continue
            os.makedirs(os.path.dirname(full), exist_ok=True)
            with open(full, "wb") as fh:
                fh.write(data)
            _reported[rel] = _stat(full)
            _forget_module(rel)
        except OSError as e:
            problems.append(f"{rel}: {e.strerror}")
    # files the browser deleted (or renamed) since they were last in sync
    for rel in [r for r in list(_reported) if r not in wanted]:
        _reported.pop(rel, None)
        with contextlib.suppress(OSError, ValueError):
            _, full = _safe(rel, write=True)
            if os.path.isfile(full):
                os.remove(full)
                _forget_module(rel)
    keep_dirs = set()
    for d in dirs or []:
        with contextlib.suppress(ValueError, OSError):
            rel, full = _safe(d, write=True)
            os.makedirs(full, exist_ok=True)
            keep_dirs.add(rel)
    for rel in wanted:
        while "/" in rel:
            rel = rel.rsplit("/", 1)[0]
            keep_dirs.add(rel)
    for rel in sorted(_known_dirs - keep_dirs, key=len, reverse=True):      # deepest first
        with contextlib.suppress(OSError, ValueError):
            _, full = _safe(rel, write=True)
            pyc = os.path.join(full, "__pycache__")
            if os.path.isdir(pyc):
                for x in os.listdir(pyc):
                    os.remove(os.path.join(pyc, x))
                os.rmdir(pyc)
            os.rmdir(full)                      # only when it's empty
    _known_dirs.clear()
    _known_dirs.update(keep_dirs)
    return problems


def _listing():
    """The working folder: every file (text of the changed ones), the folders, the read-only sample data."""
    files, dirs = [], []
    for here, subdirs, names in os.walk(ROOT):
        rel_here = os.path.relpath(here, ROOT)
        rel_here = "" if rel_here == "." else rel_here.replace(os.sep, "/")
        depth = rel_here.count("/") + 1 if rel_here else 0
        subdirs[:] = sorted(d for d in subdirs if not d.startswith(".") and d not in HIDDEN_TOP and d != "__pycache__"
                            and not os.path.islink(os.path.join(here, d)) and depth < 4)
        if rel_here:
            dirs.append(rel_here)
        for name in sorted(names):
            if name.startswith(".") or (not rel_here and name in HIDDEN_TOP) or name.endswith(".pyc"):
                continue
            full = os.path.join(here, name)
            if os.path.islink(full) or not os.path.isfile(full):
                continue
            rel = f"{rel_here}/{name}" if rel_here else name
            stamp = _stat(full)
            entry = {"path": rel, "size": stamp[1]}
            if rel.split("/")[0] == "data":
                entry["readonly"] = True
            elif stamp[1] > MAX_TEXT:
                entry["big"] = True
            elif _reported.get(rel) != stamp:
                try:
                    with open(full, "rb") as fh:
                        entry["text"] = fh.read().decode("utf-8")
                except UnicodeDecodeError:
                    entry["binary"] = True
                except OSError:
                    continue
            if "readonly" not in entry:
                _reported[rel] = stamp
                if rel_here:
                    _known_dirs.add(rel_here)
            files.append(entry)
            if len(files) >= MAX_LISTED:
                return {"files": files, "dirs": dirs, "truncated": True}
    for d in dirs:
        if d.split("/")[0] != "data":
            _known_dirs.add(d)
    return {"files": files, "dirs": dirs}


# ------------------------------------------------------------------------------------------------ the loop
_send({"ready": True})
while True:
    msg = requests.get()
    if msg is None:
        break
    try:
        op = msg.get("op")
        if op == "run":
            problems = _sync(msg.get("files"), msg.get("dirs")) if "files" in msg else []
            results_ = []
            _progress.update(done=results_, rec=None, stdin=bool(msg.get("stdin", True)))
            stop = False
            for cell in msg.get("cells", []):
                if stop:
                    results_.append({"id": cell.get("id"), "stdout": "", "display": None, "images": [], "skipped": True,
                                     "outputs": [], "error": "Not run — a cell above was stopped."})
                    continue
                rec = _run_cell(cell)
                results_.append(rec)
                if rec.get("interrupted"):
                    stop = True
            reply = {"cells": results_, "vars": _vars()}
            if msg.get("list", True):
                reply.update(_listing())
            if problems:
                reply["file_problems"] = problems[:10]
            _send(reply)
        elif op == "sync":
            _send({"file_problems": _sync(msg.get("files"), msg.get("dirs")), **_listing()})
        elif op == "vars":
            _send({"vars": _vars()})
        elif op == "inspect":
            _send(_inspect(str(msg.get("name", ""))))
        elif op == "complete":
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                _send({"result": _complete(str(msg.get("code", "")), int(msg.get("pos", 0)))})
        elif op == "doc":
            with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
                _send(_doc_at(str(msg.get("code", "")), int(msg.get("pos", 0))))
        else:
            _send({"error": "unknown request"})
    except KeyboardInterrupt:
        _send({"error": "interrupted"})
    except Exception as exc:
        _send({"error": f"{type(exc).__name__}: {exc}"})
