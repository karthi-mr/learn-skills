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
code = sys.stdin.read()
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
def add(line, col, end_line, end_col, severity, message, source, code_=""):
    out.append({"line": max(1, int(line or 1)), "col": max(0, int(col or 0)), "end_line": max(1, int(end_line or line or 1)),
                "end_col": max(1, int(end_col or 0)), "severity": severity, "message": message, "source": source, "code": code_})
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
print(json.dumps(out))
'''

SHELLCHECK_LEVEL = {"error": "error", "warning": "warning", "info": "info", "style": "info"}


def _clip(problems: list[dict[str, Any]]) -> list[dict[str, Any]]:
    return problems[:MAX_PROBLEMS]


def lint_python(code: str, mode: str = "full") -> list[dict[str, Any]]:
    tmp = _new_tmp("lint_")
    try:
        proc = _run([sys.executable, "-I", "-c", PY_LINT, "syntax" if mode == "syntax" else "full"],
                    cwd=tmp, env=_sandbox_env(tmp), input=code, timeout=8)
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
