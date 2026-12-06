# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   combinations.py        Generating subsets, permutations, combinations and parentheses
#   boards.py              Backtracking on boards: N-Queens, Sudoku, word search
#   divide_conquer.py      Divide and conquer: fast power, counting inversions

from combinations import subsets_with_dup, unique_permutations, combination_sum, generate_parentheses
from boards import n_queens_count, solve_sudoku, word_exists
from divide_conquer import my_pow, count_inversions

__all__ = [
    "subsets_with_dup",
    "unique_permutations",
    "combination_sum",
    "generate_parentheses",
    "n_queens_count",
    "solve_sudoku",
    "word_exists",
    "my_pow",
    "count_inversions",
]
