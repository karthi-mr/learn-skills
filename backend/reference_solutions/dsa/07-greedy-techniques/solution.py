"""Phase 7 — Greedy & Techniques Arsenal (reference solution)."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   intervals.py           Interval problems
#   greedy.py              Greedy choices: gas stations, jumps
#   monotonic_stack.py     Largest rectangle with a monotonic stack
#   bit_tricks.py          Bit tricks
#   combinatorics.py       Primes and nCr modulo a prime
#   string_search.py       Pattern search with KMP

from intervals import erase_overlap_intervals, merge_intervals, min_meeting_rooms
from greedy import can_complete_circuit, min_jumps
from monotonic_stack import largest_rectangle
from bit_tricks import single_number_ii
from combinatorics import MOD, count_primes, _fact, _inv, _ensure, ncr_mod
from string_search import kmp_search

__all__ = [
    "erase_overlap_intervals",
    "merge_intervals",
    "min_meeting_rooms",
    "can_complete_circuit",
    "min_jumps",
    "largest_rectangle",
    "single_number_ii",
    "MOD",
    "count_primes",
    "_fact",
    "_inv",
    "_ensure",
    "ncr_mod",
    "kmp_search",
]
