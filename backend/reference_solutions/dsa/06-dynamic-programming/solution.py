"""Phase 6 — DP Gauntlet (reference solution)."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   dp_1d.py               One-dimensional DP: robbing houses, coins, LIS, partitioning
#   dp_2d.py               Two-dimensional DP: edit distance, regex matching, bursting balloons, stock trades
#   dp_advanced.py         Bitmask and digit DP

from dp_1d import rob, coin_change, lis_length, can_partition
from dp_2d import edit_distance, is_match, max_coins, max_profit_k
from dp_advanced import tsp, count_distinct_digit_numbers

__all__ = [
    "rob",
    "coin_change",
    "lis_length",
    "can_partition",
    "edit_distance",
    "is_match",
    "max_coins",
    "max_profit_k",
    "tsp",
    "count_distinct_digit_numbers",
]
