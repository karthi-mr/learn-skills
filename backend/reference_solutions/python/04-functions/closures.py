"""Functions that remember state: counters, multipliers."""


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
