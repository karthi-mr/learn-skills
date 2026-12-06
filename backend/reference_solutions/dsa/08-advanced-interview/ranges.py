"""Range queries and overlaps."""

import math


class SqrtRangeSum:
    def __init__(self, nums):
        self.a = list(nums)
        self.b = max(1, math.isqrt(len(self.a)))
        self.blocks = [0] * (len(self.a) // self.b + 1)
        for i, x in enumerate(self.a):
            self.blocks[i // self.b] += x

    def update(self, i, val):
        self.blocks[i // self.b] += val - self.a[i]
        self.a[i] = val

    def query(self, l, r):
        s, b, a = 0, self.b, self.a
        while l <= r and l % b:
            s += a[l]
            l += 1
        while l + b - 1 <= r:
            s += self.blocks[l // b]
            l += b
        while l <= r:
            s += a[l]
            l += 1
        return s


def max_overlap(intervals):
    events = []
    for s, e in intervals:
        events.append((s, 1))
        events.append((e, -1))
    events.sort()
    cur = best = 0
    for _, d in events:
        cur += d
        best = max(best, cur)
    return best
