"""The Classic Five — see the brief for each function's exact contract."""

from collections import Counter

PAIRS = {")": "(", "]": "[", "}": "{"}


def two_sum(nums: list[int], target: int) -> list[int] | None:
    first_index = {}                          # value -> first index seen
    for j, x in enumerate(nums):
        i = first_index.get(target - x)
        if i is not None:
            return [i, j]
        first_index.setdefault(x, j)
    return None


def is_balanced(s: str) -> bool:
    stack = []
    for ch in s:
        if ch in "([{":
            stack.append(ch)
        elif ch in PAIRS:
            if not stack or stack.pop() != PAIRS[ch]:
                return False
    return not stack


def merge_intervals(intervals: list[list[int]]) -> list[list[int]]:
    merged: list[list[int]] = []
    for start, end in sorted(intervals):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    return merged


def top_k_words(words: list[str], k: int) -> list[str]:
    if k <= 0:
        return []
    counts = Counter(words)
    return sorted(counts, key=lambda w: (-counts[w], w))[:k]


def longest_unique(s: str) -> int:
    last, start, best = {}, 0, 0
    for i, ch in enumerate(s):
        if last.get(ch, -1) >= start:
            start = last[ch] + 1
        last[ch] = i
        best = max(best, i - start + 1)
    return best
