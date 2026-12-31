"""The JavaScript lessons' Node.js: the image has a supported version, and its own localStorage stays out of the way."""
import shutil

import pytest

from app.config import get_settings
from app.grader import service

pytestmark = pytest.mark.skipif(not shutil.which("node"), reason="needs Node.js")


def test_plain_javascript_has_no_half_working_local_storage():
    result = service.run_javascript("console.log(typeof localStorage);")
    assert (result["stdout"], result["stderr"], result["exit_code"]) == ("undefined\n", "", 0)


@pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(), reason="needs the React toolkit (Docker image)")
def test_dom_lessons_use_the_pages_local_storage():
    result = service.run_javascript(
        "localStorage.setItem('theme', 'dark'); console.log(localStorage.getItem('theme'));", html="<p>hi</p>")
    assert (result["stdout"], result["stderr"], result["exit_code"]) == ("dark\n", "", 0)


@pytest.mark.skipif(not (get_settings().react_kit / "node_modules").exists(), reason="needs the React toolkit (Docker image)")
def test_modern_features_the_lessons_run():
    """Lessons run these with the Run button; an older Node.js would show learners an error."""
    result = service.run_javascript("""
      { using file = { [Symbol.dispose]() { console.log("closed"); } }; }
      console.log(Temporal.PlainDate.from("2027-01-31").add({ months: 1 }).toString());
      console.log(new Map().getOrInsert("a", 1), new Set([1]).union(new Set([2])).size, RegExp.escape("."));
    """)
    assert (result["stdout"], result["stderr"]) == ("closed\n2027-02-28\n1 2 \\.\n", "")
