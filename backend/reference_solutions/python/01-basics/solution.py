"""Text Toolkit — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   text_utils.py          Text helpers: counting, capitalising, palindromes, initials, truncating
#   conversions.py         Formatting and unit conversions: prices, temperatures, durations

from text_utils import word_count, capitalize_words, is_palindrome, initials, count_vowels, truncate
from conversions import format_price, celsius_to_fahrenheit, seconds_to_hms

__all__ = [
    "word_count",
    "capitalize_words",
    "is_palindrome",
    "initials",
    "count_vowels",
    "truncate",
    "format_price",
    "celsius_to_fahrenheit",
    "seconds_to_hms",
]
