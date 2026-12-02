"""Downloadable sample tests (app/content/sample_tests.py): every code project gets a runnable zip."""
import ast
import io
import zipfile

from app.config import get_settings
from app.content.loader import ContentRegistry
from app.content.sample_tests import build

registry = ContentRegistry()
registry.load(get_settings().content_dir)


def test_every_code_project_has_sample_tests():
    count = 0
    for topic in registry.topics.values():
        for m in topic.modules:
            p = m.project
            if p is None:
                continue
            built = build(m)
            if p.notebook or p.web:
                assert built is None, m.slug                       # those checks already run in the browser
                continue
            runnable = any(c["type"] in ("unit", "vitest", "http") for c in p.criteria)
            assert bool(built) == runnable, f"{topic.slug}/{m.slug}"     # e.g. "write your own tests" projects: none
            if not built:
                continue
            name, data = built
            files = zipfile.ZipFile(io.BytesIO(data)).namelist()
            assert name.endswith(".zip") and any(f.endswith("README.md") for f in files)
            for f in files:
                text = zipfile.ZipFile(io.BytesIO(data)).read(f).decode()
                if f.endswith(".py"):
                    tree = ast.parse(text)                          # valid Python
                    tests = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name.startswith("test")]
                    assert len(tests) <= 1, f                       # a sample: at most one test per check
                if f.endswith((".js", ".jsx", ".ts", ".tsx")) and "/tests/" in f and "setup" not in f:
                    assert "@submission" not in text               # imports point at the learner's own file
            count += 1
    assert count >= 90


def test_api_projects_list_their_requests():
    fastapi = registry.topics["fastapi"]
    name, data = build(fastapi.modules[0])
    z = zipfile.ZipFile(io.BytesIO(data))
    checks = z.read(next(f for f in z.namelist() if f.endswith("API_CHECKS.md"))).decode()
    assert "`GET /books/latest`" in checks and "status **200**" in checks
