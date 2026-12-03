"""Folders the tests read that live outside the `app` package. The tests may run from a copy of the tests folder
(e.g. inside the backend container), so each is looked up in a few places — and a test that needs one that isn't
there is skipped with the reason, instead of failing."""
import os
from pathlib import Path

import app

HERE = Path(__file__).resolve().parent
BACKEND = Path(app.__file__).resolve().parent.parent       # where the code under test lives


def find(env: str, *names: str) -> Path | None:
    """The first existing folder: $env, then <tests>/../<name>, <app>/../<name>, ./<name>."""
    if os.environ.get(env):
        p = Path(os.environ[env])
        return p if p.exists() else None
    for base in (HERE.parent, BACKEND, Path.cwd()):
        p = base.joinpath(*names)
        if p.exists():
            return p
    return None


REFERENCE_SOLUTIONS = find("REFERENCE_SOLUTIONS", "reference_solutions")
NO_REFERENCE = "reference_solutions/ isn't here — run from the repo's backend folder or set REFERENCE_SOLUTIONS"
