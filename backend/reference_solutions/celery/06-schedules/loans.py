"""The library's loans, mail service and clock. Leave this file as it is."""

from datetime import datetime, timezone

_loans, _mails, _keys, _clock = {}, [], set(), []


def add(loan_id, member, due, returned=False):
    _loans[loan_id] = {"id": loan_id, "member": member, "due": due, "returned": returned}


def all_loans():
    return [dict(loan) for loan in _loans.values()]


def get(loan_id):
    return dict(_loans[loan_id])


def now():
    """The current time in UTC."""
    return _clock[-1] if _clock else datetime.now(timezone.utc)


def set_now(moment):
    """Stop the clock at a moment, for tests."""
    _clock.append(moment)


def claim(key):
    """True the first time for a key, False every later time (like a unique key in a database)."""
    size = len(_keys)
    _keys.add(key)
    return len(_keys) > size


def send_mail(member, text):
    _mails.append((member, text))


def mails():
    return list(_mails)


def reset():
    for store in (_loans, _mails, _keys, _clock):
        store.clear()
