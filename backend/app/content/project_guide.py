"""The same "How to do this project" and "What is graded" guide under every project brief.

Generated from the project itself (its kind, entry file, criteria and any time limits in the hidden tests), so every
project explains the workflow and the grading in the same words and it can never drift from the real checks.
"""

from __future__ import annotations

import re
from .loader import Module, Project

KIND_LABEL = {
    "unit": "Hidden tests", "vitest": "Hidden tests", "pytest": "Your own tests", "http": "HTTP requests to your app",
    "static": "Code check", "tsc": "Type check (tsc --strict)", "mypy": "Type check (mypy --strict)",
    "notebook": "Notebook task", "web": "Skills check",
}

# How to try the code on your own machine, by entry-file type
LOCAL = {
    ".py": "Run `python {file}` for anything it prints, or `python -i {file}` and call your functions by hand "
           "(e.g. `>>> my_function(...)`). Turn the examples in the brief into `assert` lines to test them quickly.",
    ".js": "Make a scratch file `try.mjs` next to it with `import {{ … }} from \"./{file}\";` and some `console.log(...)` "
           "calls, then run `node try.mjs` (Node 22 or newer).",
    ".ts": "Run it with `npx tsx {file}` and type-check it with `npx tsc --strict --noEmit {file}`.",
    ".jsx": "Paste the component into the Playground's React tab to see it, or run it in a Vite app (`npm create vite@latest`).",
    ".tsx": "Paste the component into the Playground's React tab to see it, or run it in a Vite + TypeScript app.",
    ".sh": "Run `bash {file} <arguments>` in a terminal (the Playground's Bash tab works too). `bash -n {file}` checks the "
           "syntax and `shellcheck {file}` finds common mistakes.",
    ".yml": "Check the YAML with a validator (or `python -c \"import yaml,sys; yaml.safe_load(open('{file}'))\"`).",
    ".yaml": "Check the YAML with a validator (or `python -c \"import yaml,sys; yaml.safe_load(open('{file}'))\"`).",
}
FASTAPI_LOCAL = ("Run `uvicorn main:app --reload` and open http://127.0.0.1:8000/docs to try every endpoint; the HTTP checks "
                 "send the same requests.")
FLASK_LOCAL = ("Run `flask --app {app} run --debug` and open http://127.0.0.1:5000/ to try every page and endpoint "
               "(curl or the browser); the HTTP checks send the same requests.")
DJANGO_LOCAL = ("In the project folder, run `python manage.py migrate --run-syncdb` once, then `python manage.py runserver`, and "
                "open http://127.0.0.1:8000/; the HTTP checks send the same requests a browser would.")

_TIMED = re.compile(r"perf_counter|process_time|time\.time\(|Date\.now\(\)|performance\.now\(\)")


def _is_flask(project: Project) -> bool:
    """A Flask project: its starter code imports Flask."""
    sources = [project.starter or "", *project.starter_files.values()]
    return any(re.search(r"^\s*(from flask\b|import flask\b)", src, re.MULTILINE) for src in sources)


def _is_django(project: Project) -> bool:
    return "manage.py" in project.starter_files


def _kind(project: Project) -> str:
    if project.notebook:
        return "notebook"
    if project.web:
        return "web"
    return "zip" if "/" in project.entrypoint or ".zip" in project.deliverable.lower() else "file"


def _timed(project: Project) -> bool:
    return any(c.get("timeout") or _TIMED.search(str(c.get("tests", ""))) for c in project.criteria)


def project_guide(module: Module) -> str:
    """Markdown shown under the brief: the workflow for this kind of project, then the grading table."""
    p = module.project
    assert p is not None
    kind = _kind(p)
    out = ["## 🛠️ How to do this project", ""]
    if kind == "notebook":
        out += [
            "1. **Read the brief**, then work through the notebook below from top to bottom — run the set-up cells first;",
            "   later cells use the variables they create.",
            "2. Each **task** cell says exactly what to compute and which variable (or chart) to leave behind. Write your",
            "   code in it and press **Run** to see the output.",
            "3. **Run all** to run the whole notebook from the top, then **Submit for grading**. Submitting re-runs every",
            "   cell and scores each task's hidden check (the variables and charts your cells produced); you'll see which",
            "   tasks passed and why the others didn't. Your code is saved in this browser as you type.",
            "4. Resubmit as often as you like — your **best score** counts.",
        ]
    elif kind == "web":
        out += [
            "1. **Read the brief**, then do the tasks below one at a time. Each task says what the page must look like",
            "   or contain.",
            "2. Edit the HTML and CSS — the preview updates as you type. **Check this task** runs its checks in your",
            "   browser (practice, nothing is saved).",
            "3. Press **Submit for grading** when you're done. Resubmit as often as you like — your **best score** counts, and the",
            "   reference solutions unlock after your first submission.",
        ]
    else:
        ext = re.search(r"\.[a-z]+$", p.entrypoint)
        ext = ext.group(0) if ext else ""
        if p.starter or p.starter_files:
            starter = "starter code and starter files" if p.starter_files else "starter code"
            out += [
                f"1. **Read the whole brief and the {starter}** below. The starter already contains every name the",
                "   tests use (functions, classes, files) with a comment saying exactly what each must do — keep those",
                "   names and signatures.",
                "2. **Write the code** on this page with **Write code here** (the starter is already loaded) or in your",
                f"   own editor (**Download {p.entrypoint}**).",
            ]
        else:
            out += [
                "1. **Read the whole brief.** It lists every file, endpoint, field and status code the checks use — keep",
                "   the names and paths exactly as written.",
                f"2. **Write the code** on this page with **Write code here** (start a new `{p.entrypoint}`) or in your own",
                "   editor.",
            ]
        from .sample_tests import build as _sample_tests
        has_samples = _sample_tests(module) is not None
        out += [
            "3. **Try it as you go.** **Run** (single-file projects) executes the file and shows its output; **Check my code** runs every",
            "   grading check below *without saving anything* and tells you which pass and why the others fail.",
        ]
        if has_samples:
            out += ["   **Download sample tests** (below) gives you one real test from every check to run on your own",
                    "   machine."]
        if kind == "zip":
            out += [
                f"4. **Submit for grading** — in the editor, or upload a **.zip** of your project folder with the files at",
                f"   the paths shown in the brief (the main file is `{p.entrypoint}`).",
            ]
        else:
            out += [f"4. **Submit for grading** — in the editor, or upload your `{p.entrypoint}` file."]
        out += ["5. Resubmit as often as you like — your **best score** counts.", ""]
        local = FASTAPI_LOCAL if ext == ".py" and any(c["type"] == "http" for c in p.criteria) else LOCAL.get(ext)
        if local == FASTAPI_LOCAL and _is_flask(p):
            local = FLASK_LOCAL
        if _is_django(p):
            local = DJANGO_LOCAL
        if local:
            out += [f"**Trying it on your own machine:** "
                    f"{local.format(file=p.entrypoint.split('/')[-1], app=p.entrypoint.removesuffix('/__init__.py').removesuffix('.py').replace('/', '.'))}"]
    out += ["", "## ✅ What is graded", "", "| Check | How it's checked | Points |", "|---|---|---|"]
    for c in p.criteria:
        title = str(c["title"]).replace("|", "\\|")
        out.append(f"| {title} | {KIND_LABEL.get(c['type'], 'Check')} | {c['points']} |")
    out += ["", f"You pass with **{p.pass_mark} / 100** or more."]
    if kind not in ("notebook", "web") and _timed(p):
        out += ["", "⏱️ Some checks also **time your code on large inputs** (a few seconds at most). A correct but slow",
                "solution — for example O(n²) where the brief asks for O(n) — fails those checks, so aim for the",
                "complexity the brief gives."]
    if any(c["type"] == "static" for c in p.criteria):
        out += ["", "🔎 **Code checks** read your source for the technique named in the check (and sometimes for things",
                "you must *not* use). The check's title says what it looks for."]
    return "\n".join(out)

