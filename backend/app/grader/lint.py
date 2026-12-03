"""Problems for the code editors, like VS Code's: Python (syntax errors and warnings from the compiler, then Pyflakes —
undefined names, unused imports and variables, redefinitions…) and Bash (ShellCheck). Both run in the sandbox like any
learner code: the code goes in on stdin, a JSON list of problems comes back.

Each problem: {line, col, end_line, end_col (1-based, end exclusive; col 0 = the whole line), severity: error|warning|info, message, source, code}.
"""
from __future__ import annotations

import json
import subprocess
import sys
from typing import Any

from .service import _cleanup, _new_tmp, _run, _sandbox_env

MAX_PROBLEMS = 200

# Runs in the sandbox: python -I -c PY_LINT <mode>   ('full' = syntax + Pyflakes, 'syntax' = syntax only — notebook
# cells, where a name may come from another cell)
PY_LINT = r'''
import ast, json, sys, warnings
mode = sys.argv[1] if len(sys.argv) > 1 else "full"
payload = json.loads(sys.stdin.read() or "{}")
code = payload.get("code", "")
context = [c for c in payload.get("context", []) if isinstance(c, str)]   # the notebook's other cells
modules = {k: v for k, v in (payload.get("modules") or {}).items() if isinstance(k, str) and isinstance(v, str)}   # other files
out = []
if mode == "syntax":
    # notebook cells: IPython syntax (%magic, !cmd, x = !cmd, obj?) is fine there — the kernel turns it into Python.
    # Replace those lines with plain statements of the same indent so line numbers stay put; a %%cell magic's body
    # isn't Python at all.
    import re
    if code.lstrip().startswith("%%"):
        print("[]"); sys.exit(0)
    def _plain(line):
        body = line.lstrip()
        pad = line[:len(line) - len(body)]
        if body.startswith(("%", "!")) or re.match(r"[\w.]+\?{1,2}\s*$", body):
            return pad + "pass"
        m = re.match(r"([\w.,\s\[\]()*]+?)\s*=\s*[%!]", body)
        if m:
            return pad + m.group(1) + " = None"
        return line
    code = "\n".join(_plain(x) for x in code.split("\n"))
    context = ["\n".join(_plain(x) for x in c.split("\n")) for c in context if not c.lstrip().startswith("%%")]
def add(line, col, end_line, end_col, severity, message, source, code_=""):
    out.append({"line": max(1, int(line or 1)), "col": max(0, int(col or 0)), "end_line": max(1, int(end_line or line or 1)),
                "end_col": max(1, int(end_col or 0)), "severity": severity, "message": message, "source": source, "code": code_})
def _chars(text_lines, line, col):
    """ast's byte offset → a 1-based character column (the editor counts characters)."""
    t = text_lines[line - 1] if 0 < line <= len(text_lines) else ""
    return len(t.encode("utf-8")[:col].decode("utf-8", "ignore")) + 1
def _bindings(tree):
    """How many times each name is bound anywhere (assignments, imports, defs, parameters, del, except … as …)."""
    seen = {}
    def bump(n):
        seen[n] = seen.get(n, 0) + 1
    for node in ast.walk(tree):
        if isinstance(node, ast.Name) and not isinstance(node.ctx, ast.Load):
            bump(node.id)
        elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)):
            bump(node.name)
        elif isinstance(node, ast.arg):
            bump(node.arg)
        elif isinstance(node, ast.alias):
            bump((node.asname or node.name).split(".")[0])
        elif isinstance(node, (ast.Global, ast.Nonlocal)):
            for n in node.names:
                bump(n); bump(n)
        elif isinstance(node, ast.ExceptHandler) and node.name:
            bump(node.name)
        elif type(node).__name__ in ("MatchAs", "MatchStar") and getattr(node, "name", None):
            bump(node.name)
        elif type(node).__name__ == "MatchMapping" and getattr(node, "rest", None):
            bump(node.rest)
    return seen
def _spec_from_ast(a, skip):
    """ast.arguments → [(name, kind, has_default)]; kind: po (positional-only), pk, vp (*args), ko (keyword-only), vk (**kw)."""
    pos = [(p.arg, "po") for p in a.posonlyargs] + [(p.arg, "pk") for p in a.args]
    first_default = len(pos) - len(a.defaults)
    spec = [(n, k, i >= first_default) for i, (n, k) in enumerate(pos)][skip:]
    if a.vararg:
        spec.append((a.vararg.arg, "vp", True))
    spec += [(p.arg, "ko", d is not None) for p, d in zip(a.kwonlyargs, a.kw_defaults)]
    if a.kwarg:
        spec.append((a.kwarg.arg, "vk", True))
    return spec
def _spec_from_signature(sig):
    import inspect
    kinds = {inspect.Parameter.POSITIONAL_ONLY: "po", inspect.Parameter.POSITIONAL_OR_KEYWORD: "pk",
             inspect.Parameter.VAR_POSITIONAL: "vp", inspect.Parameter.KEYWORD_ONLY: "ko", inspect.Parameter.VAR_KEYWORD: "vk"}
    return [(p.name, kinds[p.kind], p.default is not inspect.Parameter.empty or p.kind in (inspect.Parameter.VAR_POSITIONAL,
             inspect.Parameter.VAR_KEYWORD)) for p in sig.parameters.values()]
def _definitions(trees, bound):
    """Functions and classes bound once → ({name: spec}, {class: {method: spec}}). Methods: only for classes that
    nothing inherits from and that don't replace the method on the instance (self.greet = …)."""
    in_class = {id(b) for t in trees for c in ast.walk(t) if isinstance(c, ast.ClassDef) for b in c.body}
    bases = {b.id for t in trees for c in ast.walk(t) if isinstance(c, ast.ClassDef) for b in c.bases if isinstance(b, ast.Name)}
    specs, methods = {}, {}
    for node in (n for t in trees for n in ast.walk(t)):
        if bound.get(getattr(node, "name", None)) != 1 or id(node) in in_class or getattr(node, "decorator_list", None):
            continue
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            specs[node.name] = _spec_from_ast(node.args, 0)
        elif isinstance(node, ast.ClassDef) and not node.bases and not node.keywords:
            members = {b.name: b for b in node.body if isinstance(b, (ast.FunctionDef, ast.AsyncFunctionDef))}
            if "__new__" in members or "__getattr__" in members or "__getattribute__" in members:
                continue
            init = members.get("__init__")
            if init is None:
                specs[node.name] = []                        # object.__init__: no arguments
            elif not init.decorator_list:
                specs[node.name] = _spec_from_ast(init.args, 1)
            if node.name in bases:
                continue
            replaced = {a.attr for a in ast.walk(node) if isinstance(a, ast.Attribute) and isinstance(a.ctx, ast.Store)}
            replaced |= {t.id for b in node.body if isinstance(b, (ast.Assign, ast.AnnAssign))
                         for t in (b.targets if isinstance(b, ast.Assign) else [b.target]) if isinstance(t, ast.Name)}
            own = {}
            for name, fn in members.items():
                if name.startswith("__") or name in replaced or sum(1 for b in node.body if getattr(b, "name", None) == name) != 1:
                    continue
                decos = [d.id for d in fn.decorator_list if isinstance(d, ast.Name)]
                if len(decos) != len(fn.decorator_list) or any(d not in ("staticmethod", "classmethod") for d in decos):
                    continue                                 # @property, @functools.cache…: not a plain call
                own[name] = _spec_from_ast(fn.args, 0 if "staticmethod" in decos else 1)
                if decos:                                    # Person.make(…) works for these on the class itself
                    own[(name,)] = own[name]
            methods[node.name] = own
    return specs, methods
_module_cache = {}
def _module_defs(source):
    """A Playground file → its (specs, methods), or None when it doesn't parse."""
    if source not in _module_cache:
        try:
            t = compile(source, "module.py", "exec", ast.PyCF_ONLY_AST)
            _module_cache[source] = None if any(isinstance(n, ast.ImportFrom) and any(a.name == "*" for a in n.names) for n in ast.walk(t)) \
                else _definitions([t], _bindings(t))
        except (SyntaxError, ValueError, RecursionError, MemoryError):
            _module_cache[source] = None
    return _module_cache[source]
def _check_calls(tree, src, others=(), modules=None):
    """`others`: trees of the notebook's other cells — their functions count, and so do their (re)bindings.
    `modules`: the Playground's other files {module name: source} — `from utils import add` / `utils.add(…)`."""
    import builtins, inspect
    lines = src.split("\n")
    trees = [tree, *others]
    if any(isinstance(n, ast.ImportFrom) and any(a.name == "*" for a in n.names) for t in trees for n in ast.walk(t)):
        return                                               # from x import *: any name may come from there
    bound = {}
    for t in trees:
        for k, v in _bindings(t).items():
            bound[k] = bound.get(k, 0) + v
    specs, methods = _definitions(trees, bound)
    namespaces = {}                                          # import utils (as u) → its specs, for u.add(…)
    for node in (n for t in trees for n in ast.walk(t)):
        if isinstance(node, ast.ImportFrom) and not node.level and node.module in (modules or {}):
            found = _module_defs(modules[node.module])
            for a in node.names if found else []:
                local = a.asname or a.name
                if bound.get(local) == 1 and local not in specs:
                    if a.name in found[0]:
                        specs[local] = found[0][a.name]
                    if a.name in found[1]:
                        methods[local] = found[1][a.name]
        elif isinstance(node, ast.Import):
            for a in node.names:
                local = a.asname or a.name
                if a.name in (modules or {}) and "." not in local and bound.get(local) == 1:
                    found = _module_defs(modules[a.name])
                    if found:
                        namespaces[local] = found
    # instances: p = Person(…) (bound once) → the methods of Person
    instances = {}
    for node in (n for t in trees for n in ast.walk(t)):
        target, value = None, None
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target, value = node.targets[0], node.value
        elif isinstance(node, ast.AnnAssign) and node.value is not None:
            target, value = node.target, node.value
        if isinstance(target, ast.Name) and bound.get(target.id) == 1 and isinstance(value, ast.Call) \
                and isinstance(value.func, ast.Name) and value.func.id in methods:
            instances[target.id] = value.func.id
    # self.greet(…) inside a method of the class → its own methods
    owner = {}
    for t in trees:
        for c in ast.walk(t):
            if isinstance(c, ast.ClassDef) and c.name in methods:
                for fn in c.body:
                    if isinstance(fn, (ast.FunctionDef, ast.AsyncFunctionDef)) and fn.args.args and fn.args.args[0].arg == "self" \
                            and not fn.decorator_list:
                        for n in ast.walk(fn):
                            owner[id(n)] = c.name
    def span(a, b):
        return (a.lineno, _chars(lines, a.lineno, a.col_offset), b.end_lineno, _chars(lines, b.end_lineno, b.end_col_offset))
    for call in ast.walk(tree):
        if not isinstance(call, ast.Call):
            continue
        spec = None
        if isinstance(call.func, ast.Name):
            name = call.func.id
            spec = specs.get(name)
            if spec is None and name not in bound and isinstance(getattr(builtins, name, None), type(len)):
                try:
                    spec = _spec_from_signature(inspect.signature(getattr(builtins, name)))
                except (TypeError, ValueError):
                    spec = None
        elif isinstance(call.func, ast.Attribute) and isinstance(call.func.value, ast.Name):
            obj, attr = call.func.value.id, call.func.attr
            if obj in namespaces:
                spec = namespaces[obj][0].get(attr)
            elif obj in instances:
                spec = methods[instances[obj]].get(attr)
            elif obj in methods and bound.get(obj) == 1:
                spec = methods[obj].get((attr,))
            elif obj == "self" and id(call) in owner and bound.get("self", 0) >= 1:
                spec = methods[owner[id(call)]].get(attr)
        if spec is None:
            continue
        if any(isinstance(x, ast.Starred) for x in call.args) or any(k.arg is None for k in call.keywords):
            continue                                         # f(*xs) / f(**kw): can't count them
        positional = [p for p in spec if p[1] in ("po", "pk")]
        has_vp = any(p[1] == "vp" for p in spec)
        has_vk = any(p[1] == "vk" for p in spec)
        by_keyword = {p[0] for p in spec if p[1] in ("pk", "ko")}
        given = set()
        found = False
        if len(call.args) > len(positional) and not has_vp:
            n = len(positional)
            add(*span(call.args[n], call.args[-1]), "error",
                f"Expected {n} positional argument{'' if n == 1 else 's'}", "Python", "reportCallIssue")
            found = True
        for i, arg in enumerate(call.args[:len(positional)]):
            given.add(positional[i][0])
        for k in call.keywords:
            if k.arg in given and k.arg in by_keyword:
                add(*span(k, k), "error", f"Multiple values for argument '{k.arg}'", "Python", "reportCallIssue")
                found = True
            elif k.arg in by_keyword:
                given.add(k.arg)
            elif not has_vk:
                add(*span(k, k), "error", f"No parameter named '{k.arg}'", "Python", "reportCallIssue")
                found = True
        missing = [p[0] for p in spec if p[1] in ("po", "pk", "ko") and not p[2] and p[0] not in given]
        if missing and not found:
            names = ", ".join(f"'{m}'" for m in missing)
            add(*span(call, call), "error",
                f"Argument{'s' if len(missing) > 1 else ''} missing for parameter{'s' if len(missing) > 1 else ''} {names}",
                "Python", "reportCallIssue")
with warnings.catch_warnings(record=True) as caught:
    warnings.simplefilter("always")
    try:
        tree = compile(code, "main.py", "exec", ast.PyCF_ONLY_AST)
    except SyntaxError as e:
        line = e.lineno or 1
        col = e.offset or 1
        end_line = e.end_lineno or line
        end_col = e.end_offset if e.end_offset and (end_line > line or e.end_offset > col) else col + 1
        add(line, col, end_line, end_col, "error", f"{type(e).__name__}: {e.msg}", "Python")
        print(json.dumps(out)); sys.exit(0)
    except (ValueError, RecursionError, MemoryError) as e:
        add(1, 1, 1, 2, "error", f"{type(e).__name__}: {e}", "Python")
        print(json.dumps(out)); sys.exit(0)
for w in caught:
    if issubclass(w.category, SyntaxWarning):
        add(w.lineno, 0, w.lineno, 0, "warning", f"SyntaxWarning: {w.message}", "Python")   # col 0: the whole line
if mode == "full":
    try:
        from pyflakes import checker, messages as M
    except ImportError:
        M = None
    if M is not None:
        errors = tuple(getattr(M, n) for n in ("UndefinedName", "UndefinedLocal", "UndefinedExport", "DuplicateArgument",
                       "ReturnOutsideFunction", "YieldOutsideFunction", "ContinueOutsideLoop", "BreakOutsideLoop",
                       "TwoStarredExpressions", "TooManyExpressionsInStarredAssignment", "StringDotFormatMissingArgument",
                       "PercentFormatMissingArgument", "ForwardAnnotationSyntaxError") if hasattr(M, n))
        infos = tuple(getattr(M, n) for n in ("UnusedImport", "UnusedVariable", "UnusedAnnotation", "ImportStarUsed",
                      "ImportStarUsage") if hasattr(M, n))
        w = checker.Checker(tree, filename="main.py")
        for m in sorted(w.messages, key=lambda m: (m.lineno, m.col)):
            sev = "error" if isinstance(m, errors) else "info" if isinstance(m, infos) else "warning"
            msg = m.message % m.message_args
            add(m.lineno, m.col + 1, m.lineno, 0, sev, msg, "Pyflakes", type(m).__name__)
# Call arguments, like Pylance: sum_2(2, 3, 2) → "Expected 2 positional arguments". Only for names we can be sure
# of: a function / class defined once (in this file, or in the notebook's cells) and never rebound, or a builtin
# function nobody shadows.
others = []
for c in context:
    try:
        others.append(compile(c, "cell.py", "exec", ast.PyCF_ONLY_AST))
    except (SyntaxError, ValueError, RecursionError, MemoryError):
        pass                                                 # a cell that doesn't parse yet: its names are unknown
try:
    _check_calls(tree, code, others, modules)
except Exception:
    pass
out.sort(key=lambda p: (p["line"], p["col"]))
print(json.dumps(out))
'''

SHELLCHECK_LEVEL = {"error": "error", "warning": "warning", "info": "info", "style": "info"}


def _clip(problems: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return problems[:MAX_PROBLEMS]


def lint_python(code: str, mode: str = "full", context: list[str] | None = None,
                modules: dict[str, str] | None = None) -> list[dict[str, Any]]:
    """`context`: the notebook's other cells — functions defined there get their calls checked here too.
    `modules`: the Playground's other files as {module name: source} — calls to what is imported from them, too."""
    tmp = _new_tmp("lint_")
    try:
        proc = _run([sys.executable, "-I", "-c", PY_LINT, "syntax" if mode == "syntax" else "full"],
                    cwd=tmp, env=_sandbox_env(tmp), input=json.dumps({"code": code, "context": context or [], "modules": modules or {}}), timeout=8)
        return _clip(json.loads(proc.stdout or "[]"))
    except (subprocess.TimeoutExpired, ValueError):
        return []
    finally:
        _cleanup(tmp)


def _shellcheck_fix(fix: Any, shift: int) -> list[dict[str, Any]] | None:
    """ShellCheck's suggested edit → [{line, col, end_line, end_col, text}] (1-based, end exclusive), or None."""
    if not isinstance(fix, dict) or not fix.get("replacements"):
        return None
    out = []
    for r in fix["replacements"]:
        try:
            line, end_line = int(r["line"]) - shift, int(r["endLine"]) - shift
            col, end_col = int(r["column"]), int(r["endColumn"])
        except (KeyError, TypeError, ValueError):
            return None
        if line < 1:
            return None
        out.append({"line": line, "col": col, "end_line": end_line, "end_col": end_col, "text": str(r.get("replacement", ""))})
    return out


def lint_bash(code: str) -> list[dict[str, Any]]:
    tmp = _new_tmp("lint_")
    try:
        script = code if code.startswith("#!") else "#!/usr/bin/env bash\n" + code
        shift = 0 if code.startswith("#!") else 1              # the shebang we added is line 1
        proc = _run(["shellcheck", "-f", "json1", "-s", "bash", "-"], cwd=tmp, env=_sandbox_env(tmp), input=script, timeout=8)
        data = json.loads(proc.stdout or "{}")
        out = []
        for c in data.get("comments", []):
            line = int(c.get("line", 1)) - shift
            if line < 1:
                continue
            problem = {"line": line, "col": int(c.get("column", 1)), "end_line": int(c.get("endLine", c.get("line", 1))) - shift,
                       "end_col": int(c.get("endColumn", 0)), "severity": SHELLCHECK_LEVEL.get(c.get("level"), "info"),
                       "message": c.get("message", ""), "source": "ShellCheck", "code": f"SC{c.get('code', '')}"}
            fix = _shellcheck_fix(c.get("fix"), shift)
            if fix:
                problem["fix"] = fix              # the editor offers it as a quick fix on the hover card
            out.append(problem)
        return _clip(out)
    except (subprocess.TimeoutExpired, ValueError):
        return []
    finally:
        _cleanup(tmp)


# ---------------------------------------------------------------- Format document (Shift+Alt+F)
class FormatError(ValueError):
    """The code couldn't be formatted (usually a syntax error) — the message says where."""


def format_code(lang: str, code: str, indent: int = 4) -> str:
    """Python: ruff format (Black style). Bash: shfmt. Both run in the sandbox like learner code."""
    import shutil

    tool = shutil.which("ruff" if lang == "python" else "shfmt")
    if tool is None:
        raise FormatError("Formatting isn't available on this server.")
    if lang == "python":
        cmd = [tool, "format", "--isolated", "--no-cache", "--line-length", "100", "--stdin-filename", "main.py", "-"]
    else:
        cmd = [tool, "-i", str(max(0, min(8, indent))), "-ci", "-bn", "-"]
    tmp = _new_tmp("fmt_")
    try:
        proc = _run(cmd, cwd=tmp, env=_sandbox_env(tmp), input=code, timeout=8)
    except subprocess.TimeoutExpired as e:
        raise FormatError("Formatting took too long.") from e
    finally:
        _cleanup(tmp)
    if proc.returncode != 0:
        msg = (proc.stderr or proc.stdout or "").strip().splitlines()
        text = next((ln for ln in msg if ln.strip()), "Couldn't format the code.")
        text = text.replace("error: Failed to parse main.py:", "Syntax error at line ").replace("<standard input>:", "Syntax error at line ")
        raise FormatError(text[:300])
    return proc.stdout
