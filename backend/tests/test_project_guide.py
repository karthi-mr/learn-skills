"""The "How to do this project / What is graded" guide shown under every project brief."""

from app.config import get_settings
from app.content.loader import ContentRegistry
from app.content.project_guide import project_guide

registry = ContentRegistry()
registry.load(get_settings().content_dir)
PROJECTS = [(t, m) for t in registry.topics.values() for m in t.modules if m.project is not None]


def test_every_project_gets_a_guide_that_lists_every_check():
    assert PROJECTS
    for topic, module in PROJECTS:
        guide = project_guide(module)
        where = f"{topic.slug}/{module.slug}"
        assert guide.startswith("## 🛠️ How to do this project"), where
        assert "## ✅ What is graded" in guide, where
        assert f"**{module.project.pass_mark} / 100**" in guide, where
        for c in module.project.criteria:
            assert str(c["title"]).replace("|", "\\|") in guide, (where, c["id"])
            assert f"| {c['points']} |" in guide, (where, c["id"])


def test_guide_matches_the_kind_of_project():
    dsa = project_guide(registry.topics["dsa"].modules[0])
    assert "Download solution.py" in dsa and "time your code" in dsa          # speed tests in the hidden checks
    js = project_guide(registry.topics["javascript"].modules[0])
    assert "node try.mjs" in js and "Code checks" in js                         # a static === check
    fastapi = registry.topics["fastapi"]
    zipped = project_guide(next(m for m in fastapi.modules if "/" in m.project.entrypoint and not m.project.starter_files))
    assert ".zip" in zipped and "It lists every file, endpoint" in zipped      # no starter code to read
    assert "uvicorn main:app" in project_guide(fastapi.modules[0])              # HTTP checks → try it with uvicorn
    nb = project_guide(next(m for m in registry.topics["numpy-pandas"].modules if m.project))
    assert "Run all" in nb and "Download" not in nb
    web = project_guide(next(m for m in registry.topics["html-css"].modules if m.project))
    assert "Check this task" in web and "time your code" not in web
