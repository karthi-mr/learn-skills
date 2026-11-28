"""Git playground: scenarios build, the repository survives between commands, merges/conflicts/rebases show up in the
graph, and file writes can't escape the repository."""
import shutil

import pytest

from app.grader import gitbox

pytestmark = pytest.mark.skipif(not shutil.which("git") or not shutil.which("bash"), reason="git/bash not installed")


def branches(g):
    return {r["name"]: r["target"] for r in g["refs"] if r["type"] == "branch"}


def test_every_scenario_builds_with_a_task():
    for s in gitbox.scenarios():
        out = gitbox.run("", None, s["id"])
        g = out["graph"]
        assert g["repo"] and g["branch"] and s["steps"], s["id"]
        assert out["state"] and (g["commits"] or s["id"] == "empty"), s["id"]
    merge = gitbox.run("", None, "merge")["graph"]
    assert set(branches(merge)) == {"main", "feature/login"} and merge["branch"] == "main"
    assert len(merge["commits"]) == 5
    assert [c["author"] for c in merge["commits"]].count("Ben") == 2


def test_state_carries_the_repository_between_commands():
    first = gitbox.run("git switch -c experiment && echo hi > notes.txt && git add notes.txt && git commit -qm 'Add notes'", None, "basics")
    assert first["exit_code"] == 0, first["stderr"]
    second = gitbox.run("git log --oneline | head -1 && git branch --show-current", first["state"])
    assert "Add notes" in second["stdout"] and "experiment" in second["stdout"]
    assert second["graph"]["branch"] == "experiment" and "experiment" in branches(second["graph"])
    notes = next(f for f in second["graph"]["files"] if f["path"] == "notes.txt")
    assert notes["content"] == "hi\n"


def test_merge_makes_a_two_parent_commit():
    out = gitbox.run("git merge --no-edit feature/login", gitbox.run("", None, "merge")["state"])
    assert out["exit_code"] == 0, out["stderr"]
    head = out["graph"]["commits"][0]
    assert len(head["parents"]) == 2 and head["subject"].startswith("Merge branch 'feature/login'")


def test_conflict_then_resolve_with_the_editor():
    state = gitbox.run("", None, "conflict")["state"]
    out = gitbox.run("git merge feature/fast", state)
    assert out["exit_code"] != 0 and "CONFLICT" in out["stdout"]
    g = out["graph"]
    assert g["state"] == "merging" and {"code": "UU", "path": "config.ini"} in g["status"]
    text = next(f for f in g["files"] if f["path"] == "config.ini")["content"]
    assert "<<<<<<<" in text and ">>>>>>>" in text
    resolved = "[server]\nport = 8080\ntimeout = 45\nworkers = 2\n"
    done = gitbox.run("git add config.ini && git commit -qm 'Merge feature/fast'", out["state"],
                      write={"path": "config.ini", "content": resolved})
    assert done["exit_code"] == 0, done["stderr"]
    assert done["graph"]["state"] is None and len(done["graph"]["commits"][0]["parents"]) == 2
    assert next(f for f in done["graph"]["files"] if f["path"] == "config.ini")["content"] == resolved


def test_rebase_moves_the_feature_onto_main():
    state = gitbox.run("", None, "rebase")["state"]
    out = gitbox.run("git rebase main", state)
    assert out["exit_code"] == 0, out["stderr"]
    check = gitbox.run("git merge-base --is-ancestor main feature/search && echo ON_TOP", out["state"])
    assert "ON_TOP" in check["stdout"]
    ff = gitbox.run("git switch -q main && git merge --ff-only feature/search", out["state"])
    b = branches(ff["graph"])
    assert ff["exit_code"] == 0 and b["main"] == b["feature/search"]


def test_writes_stay_inside_the_repository_and_links_are_not_read():
    state = gitbox.run("", None, "basics")["state"]
    for bad in ("../escape.txt", "/etc/passwd", ".git/config", ""):
        with pytest.raises(gitbox.GitBoxError):
            gitbox.run("", state, write={"path": bad, "content": "x"})
    out = gitbox.run("ln -s /etc/hostname link.txt && git add link.txt", state)
    link = next(f for f in out["graph"]["files"] if f["path"] == "link.txt")
    assert link["content"] is None and link["note"] == "gone"
    with pytest.raises(gitbox.GitBoxError):
        gitbox.run("git status", "not base64!!")
    with pytest.raises(gitbox.GitBoxError):
        gitbox.run("", None, "no-such-scenario")


def test_editors_and_pagers_never_hang():
    out = gitbox.run("git commit --allow-empty && git log", gitbox.run("", None, "basics")["state"])
    assert out["exit_code"] != 0 and out["duration_ms"] < 5000          # empty message → aborted, not waiting for vim
