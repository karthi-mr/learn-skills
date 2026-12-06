"""Phase 8 — Interview Systems Capstone (reference solution)."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   caches.py              LRU and LFU caches
#   stacks_iterators.py    A min-stack and a peeking iterator
#   ranges.py              Range queries and overlaps
#   encoding.py            Run-length compression
#   sampling.py            Random sampling and shuffling

from caches import _Node, LRUCache, LFUCache
from stacks_iterators import MinStack, _END, PeekingIterator
from ranges import SqrtRangeSum, max_overlap
from encoding import compress
from sampling import reservoir_sample, fisher_yates

__all__ = [
    "_Node",
    "LRUCache",
    "LFUCache",
    "MinStack",
    "_END",
    "PeekingIterator",
    "SqrtRangeSum",
    "max_overlap",
    "compress",
    "reservoir_sample",
    "fisher_yates",
]
