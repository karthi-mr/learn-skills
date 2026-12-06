"""Split the Python completion data into a small core and one file per package, so an editor only downloads what the
code imports. Reads the whole data (what make_python_completions.py prints) and writes:

  frontend/src/lib/pythonCompletions.json   the core, bundled with the editor: every module's name and doc line
                                            (`import ` suggestions, auto-import), the built-in functions and types
                                            (print, str, list…) in full, and "packages": the names below
  frontend/public/pycomplete/<package>.json one per top-level package (numpy, pandas, fastapi, os…): its modules'
                                            members and its classes — fetched the first time code imports it

    docker compose exec -T backend python - < scripts/make_python_completions.py > /tmp/py.json
    python3 scripts/split_python_completions.py /tmp/py.json

Run it on the existing core + package files to re-split them (it reassembles them first).
"""
import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CORE = ROOT / "frontend/src/lib/pythonCompletions.json"
PACKS = ROOT / "frontend/public/pycomplete"
# classes the core keeps whole: the built-in types, and what a built-in returns (open() → a text file)
CORE_CLASSES = {"io.TextIOWrapper"}


def package(name: str) -> str:
    return name.split(".")[0]


def assemble() -> dict:
    """The whole data again, from the core and the package files."""
    data = json.loads(CORE.read_text())
    for f in sorted(PACKS.glob("*.json")):
        part = json.loads(f.read_text())
        data["modules"].update(part["modules"])
        data["classes"].update(part["classes"])
    data.pop("packages", None)
    return data


def split(data: dict) -> tuple[dict, dict[str, dict]]:
    parts: dict[str, dict] = {}
    core = {"python": data["python"], "modules": {}, "classes": {}, "packages": []}
    for name, mod in data["modules"].items():
        if name == "builtins":
            core["modules"][name] = mod
            continue
        core["modules"][name] = {"doc": mod["doc"], "members": []}     # filled in when its package is loaded
        parts.setdefault(package(name), {"modules": {}, "classes": {}})["modules"][name] = mod
    for name, members in data["classes"].items():
        if "." not in name or name in CORE_CLASSES:
            core["classes"][name] = members
        else:
            parts.setdefault(package(name), {"modules": {}, "classes": {}})["classes"][name] = members
    core["packages"] = sorted(parts)
    return core, parts


def main() -> None:
    data = json.loads(Path(sys.argv[1]).read_text()) if len(sys.argv) > 1 else assemble()
    core, parts = split(data)
    if PACKS.exists():
        shutil.rmtree(PACKS)
    PACKS.mkdir(parents=True)
    CORE.write_text(json.dumps(core, separators=(",", ":"), ensure_ascii=False))
    for name, part in parts.items():
        (PACKS / f"{name}.json").write_text(json.dumps(part, separators=(",", ":"), ensure_ascii=False))
    print(f"core {CORE.stat().st_size // 1024} KB · {len(parts)} packages in {PACKS.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
