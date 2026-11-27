"""Render the charts shown in lessons.

Every ```python block whose first line is `# figure: <name>` is a plotting example. This script runs each lesson's
python blocks in order (one shared namespace per lesson, like a notebook) and saves the figure each figure-block
produces to frontend/public/figures/<name>.png — so the chart in the lesson is always exactly what the code makes.
Blocks starting with `# illustration` are skipped.

    python scripts/render_figures.py                 # every topic
    python scripts/render_figures.py matplotlib      # topics whose slug contains "matplotlib"

Needs matplotlib, seaborn, numpy and pandas (all in the backend image).
"""
from __future__ import annotations

import contextlib
import io
import re
import sys
import warnings
from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import yaml  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
TOPICS = ROOT / "backend" / "content" / "topics"
OUT = ROOT / "frontend" / "public" / "figures"
BLOCK = re.compile(r"```python\n(.*?)```", re.S)
FIG = re.compile(r"^# figure: ([a-z0-9-]+)\s*\n")


def main(filters: list[str]) -> int:
    warnings.filterwarnings("ignore")
    OUT.mkdir(parents=True, exist_ok=True)
    made, failed, names = 0, 0, set()
    for topic_dir in sorted(p for p in TOPICS.iterdir() if p.is_dir()):
        if filters and not any(f in topic_dir.name for f in filters):
            continue
        for path in sorted((topic_dir / "modules").glob("*.yaml")):
            module = yaml.safe_load(path.read_text(encoding="utf-8"))
            for section in module.get("sections", []):
                ns: dict = {"__name__": "__main__"}
                plt.close("all")
                for block in BLOCK.findall(section.get("content", "")):
                    if block.lstrip().startswith("# illustration"):
                        continue
                    m = FIG.match(block)
                    try:
                        with contextlib.redirect_stdout(io.StringIO()):
                            exec(compile(block, f"{section['slug']}", "exec"), ns)
                    except Exception as exc:  # noqa: BLE001
                        failed += 1
                        print(f"!! {path.name} {section['slug']}: {type(exc).__name__}: {exc}")
                        plt.close("all")
                        continue
                    if m:
                        name = m.group(1)
                        if name in names:
                            failed += 1
                            print(f"!! duplicate figure name {name}")
                        names.add(name)
                        nums = plt.get_fignums()
                        if not nums:
                            failed += 1
                            print(f"!! {name}: the block produced no figure")
                            continue
                        fig = plt.figure(nums[-1])
                        fig.savefig(OUT / f"{name}.png", dpi=110, bbox_inches="tight", facecolor="white")
                        made += 1
                    plt.close("all")
    print(f"rendered {made} figures, {failed} problems")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
