# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   number_checks.py       Number rules and sequences: FizzBuzz, primes, Collatz, digit sums
#   classifiers.py         Turning values into categories: letter grades, triangle types
#   commands.py            Parsing a typed command

from number_checks import fizzbuzz, is_prime, primes_up_to, collatz_steps, digit_sum
from classifiers import letter_grade, classify_triangle
from commands import parse_command

__all__ = [
    "fizzbuzz",
    "is_prime",
    "primes_up_to",
    "collatz_steps",
    "digit_sum",
    "letter_grade",
    "classify_triangle",
    "parse_command",
]
