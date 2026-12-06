"""Counting: binary-search counts, top-k frequent, a sliding-window counter."""

import heapq
from bisect import bisect_left, bisect_right
from collections import Counter, deque


def count_in_sorted(nums: list[int], target: int) -> int:
    return bisect_right(nums, target) - bisect_left(nums, target)


def k_most_frequent(nums: list[int], k: int) -> list[int]:
    counts = Counter(nums)
    return [v for _, v in heapq.nsmallest(k, ((-c, v) for v, c in counts.items()))]


def recent_counter(timestamps: list[int], window: int = 3000) -> list[int]:
    q, out = deque(), []
    for t in timestamps:
        q.append(t)
        while q[0] < t - window:
            q.popleft()
        out.append(len(q))
    return out
