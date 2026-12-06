# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   list_tools.py          List helpers: de-duplicating, chunking, common elements, transposing
#   word_stats.py          Word statistics: frequencies, top words, grouping by length
#   dict_tools.py          Dictionary helpers: inverting, merging inventories

from list_tools import dedupe, chunk, common_elements, transpose
from word_stats import word_frequencies, top_words, group_by_length
from dict_tools import invert, merge_inventories

__all__ = [
    "dedupe",
    "chunk",
    "common_elements",
    "transpose",
    "word_frequencies",
    "top_words",
    "group_by_length",
    "invert",
    "merge_inventories",
]
