from functools import lru_cache


def make_counter(start: int = 0):
    count = start

    def increment():
        nonlocal count
        count += 1
        return count

    return increment


def make_multiplier(factor):
    def multiply(x):
        return x * factor
    return multiply


def apply_n_times(func, n: int, value):
    for _ in range(n):
        value = func(value)
    return value


def compose(*funcs):
    def composed(x):
        for f in reversed(funcs):
            x = f(x)
        return x
    return composed


def flatten(nested) -> list:
    out = []
    for item in nested:
        if isinstance(item, (list, tuple)):
            out.extend(flatten(item))
        else:
            out.append(item)
    return out


@lru_cache(maxsize=None)
def fibonacci(n: int) -> int:
    return n if n < 2 else fibonacci(n - 1) + fibonacci(n - 2)


def safe_divide(a: float, b: float, *, default=None):
    return default if b == 0 else a / b


def summarize(*numbers: float, precision: int = 2) -> dict:
    if not numbers:
        return {"count": 0, "total": 0, "mean": None}
    total = sum(numbers)
    return {"count": len(numbers), "total": total, "mean": round(total / len(numbers), precision)}


def sort_people(people: list[dict], by: str = "age", descending: bool = False) -> list[dict]:
    return sorted(people, key=lambda p: p[by], reverse=descending)
