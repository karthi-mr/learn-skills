"""Check that the Python editors can suggest everything the module projects use: every module imported by a project's
starter code, starter files or reference solution is in the completion data (frontend/src/lib/pythonCompletions.json
and the package files in frontend/public/pycomplete/), and every name taken
`from x import name` is among that module's members. Run it with the backend's Python (it has PyYAML):

    docker compose run --rm --no-deps -v "$PWD:/repo:ro" -w /repo backend python scripts/check_python_completions.py

Add --lessons to check the ```python examples in every lesson as well. Prints what's missing and exits 1 if anything
is (0 when the editor knows every import).
"""
import ast
import importlib
import json
import re
import sys
from pathlib import Path

import yaml

ROOT = Path(__file__).resolve().parent.parent
DATA = json.loads((ROOT / "frontend/src/lib/pythonCompletions.json").read_text())
for _part in sorted((ROOT / "frontend/public/pycomplete").glob("*.json")):      # the core + every package, whole
    DATA["modules"].update(json.loads(_part.read_text())["modules"])
MODULES = DATA["modules"]
# the project's own packages and files (app.models, tests.conftest, solution…) — the editor knows them from the code
LOCAL = ("app", "tests", "solution", "conftest", "src")


def sources():
    """(where, python code) for every project starter, starter file and reference solution."""
    for path in sorted((ROOT / "backend/content/topics").glob("*/modules/*.yaml")):
        data = yaml.safe_load(path.read_text()) or {}
        project = data.get("project") or {}
        entry = project.get("entrypoint", "")
        if entry.endswith(".py") and project.get("starter"):
            yield f"{path.relative_to(ROOT)} starter", project["starter"]
        for name, code in (project.get("starter_files") or {}).items():
            if name.endswith(".py") and code:
                yield f"{path.relative_to(ROOT)} {name}", code
    for path in sorted((ROOT / "backend/reference_solutions").rglob("*.py")):
        yield str(path.relative_to(ROOT)), path.read_text()
    if "--lessons" in sys.argv:                      # the ```python examples in every lesson too
        for path in sorted((ROOT / "backend/content/topics").glob("*/modules/*.yaml")):
            for text in strings(yaml.safe_load(path.read_text())):
                for block in re.findall(r"```python\n(.*?)```", text, re.S):
                    yield f"{path.relative_to(ROOT)} lesson", block


def strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from strings(v)


def imports(code):
    """[(module, name or None)] — `import x` and `from x import y` (relative imports are local)."""
    try:
        tree = ast.parse(code)
    except SyntaxError:
        return []
    out = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            out += [(a.name, None) for a in node.names]
        elif isinstance(node, ast.ImportFrom) and node.module and not node.level:
            out += [(node.module, a.name) for a in node.names if a.name != "*"]
    return out


def installed(module):
    try:
        importlib.import_module(module)
        return True
    except Exception:
        return False


missing_modules, missing_names, not_installed, checked = {}, {}, {}, set()
for where, code in sources():
    for module, name in imports(code):
        if module.split(".")[0] in LOCAL or module == "__future__":
            continue
        checked.add((module, name))
        if module not in MODULES:
            # a lesson may show a library the sandbox doesn't have (boto3, torch…) or its own example package:
            # nothing can run it here, so there's nothing to suggest from — listed, not a failure
            if where.endswith(" lesson") and not installed(module):
                not_installed.setdefault(module, where)
            else:
                missing_modules.setdefault(module, where)
            continue
        if name and name not in {m[0] for m in MODULES[module]["members"]} and f"{module}.{name}" not in MODULES:
            missing_names.setdefault(f"{module}.{name}", where)

print(f"{len(checked)} imports checked across every project")
for module, where in sorted(missing_modules.items()):
    print(f"  missing module  {module:32} (first seen in {where})")
for name, where in sorted(missing_names.items()):
    print(f"  missing name    {name:32} (first seen in {where})")
if not_installed:
    print(f"  (not installed in the sandbox, so no suggestions: {', '.join(sorted(not_installed))})")
if missing_modules or missing_names:
    sys.exit(1)
print("Every import has suggestions.")
