# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   closures.py            Functions that remember state: counters, multipliers
#   higher_order.py        Functions that take or return functions: applying, composing, sorting with keys
#   recursion.py           Recursive functions: flattening, Fibonacci
#   utils.py               Small utilities: safe division, *args/**kwargs summaries

from closures import make_counter, make_multiplier
from higher_order import apply_n_times, compose, sort_people
from recursion import flatten, fibonacci
from utils import safe_divide, summarize

__all__ = [
    "make_counter",
    "make_multiplier",
    "apply_n_times",
    "compose",
    "sort_people",
    "flatten",
    "fibonacci",
    "safe_divide",
    "summarize",
]
