"""A pretend bank that follows a plan. Leave this file as it is.

plan(error, error, …)   the next calls raise these errors, and later calls succeed
calls()                 the charges that were attempted
pauses()                the pauses in seconds that your task asked for before its retries
"""

from celery.signals import task_retry


class Unavailable(Exception):
    pass


class Busy(Exception):
    def __init__(self, retry_after):
        super().__init__(f"try again in {retry_after} s")
        self.retry_after = retry_after


class Declined(Exception):
    pass


_plan, _calls, _pauses, _receipts = [], [], [], []


def charge(customer, cents):
    _calls.append((customer, cents))
    if _plan:
        raise _plan.pop(0)
    _receipts.append(customer)
    return f"R-{len(_receipts)}"


def plan(*errors):
    _plan.extend(errors)


def calls():
    return list(_calls)


def pauses():
    return list(_pauses)


def reset():
    _plan.clear()
    _calls.clear()
    _pauses.clear()
    _receipts.clear()


@task_retry.connect
def _note_pause(reason=None, **_):
    _pauses.append(reason.when)
