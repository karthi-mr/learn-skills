"""Functions that take or return functions: applying, composing, sorting with keys."""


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


def sort_people(people: list[dict], by: str = "age", descending: bool = False) -> list[dict]:
    return sorted(people, key=lambda p: p[by], reverse=descending)
