"""Sagas with compensation."""

from typing import Any, Callable


def run_saga(steps: list[tuple[str, Callable[[], Any], Callable[[], Any]]]) -> dict:
    completed: list[tuple[str, Callable[[], Any]]] = []
    failed_step = None
    for name, action, compensation in steps:
        try:
            action()
        except Exception:
            failed_step = name
            break
        completed.append((name, compensation))
    result = {"status": "completed", "completed": [n for n, _ in completed], "compensated": [],
              "failed_step": failed_step, "failed_compensations": []}
    if failed_step is None:
        return result
    result["status"] = "compensated"
    for name, compensation in reversed(completed):
        try:
            compensation()
            result["compensated"].append(name)
        except Exception:
            result["failed_compensations"].append(name)
    return result
