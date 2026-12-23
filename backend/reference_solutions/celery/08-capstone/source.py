"""The sales data, page by page. Leave this file as it is.

plan(None, "down", …)     what the next calls of fetch do: None works, a text is an outage with this message
before_fetch(function)    calls function(page) at the start of each fetch
"""


class Unavailable(Exception):
    pass


_plan, _calls, _hooks = [], [], []
_PRODUCTS = ["Pen, blue", 'Ink "Royal"', "Paper", "Émile's notebook"]


def page_count(customer, month):
    return 3


def fetch(customer, month, page):
    _calls.append((customer, month, page))
    for hook in _hooks:
        hook(page)
    problem = _plan.pop(0) if _plan else None
    if problem is not None:
        raise Unavailable(problem)
    return [[f"{month}-{page * 4 + i + 1:02d}", product, (page * 4 + i + 1) * 100] for i, product in enumerate(_PRODUCTS[: 4 - page])]


def plan(*steps):
    _plan.extend(steps)


def before_fetch(function):
    _hooks.append(function)


def calls():
    return list(_calls)


def reset():
    for store in (_plan, _calls, _hooks):
        store.clear()
