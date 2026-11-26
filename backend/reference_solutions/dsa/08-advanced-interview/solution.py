"""Phase 8 — Interview Systems Capstone (reference solution)."""
import math
import random
from collections import OrderedDict, defaultdict


class _Node:
    __slots__ = ("key", "val", "prev", "next")

    def __init__(self, key=0, val=0):
        self.key, self.val, self.prev, self.next = key, val, None, None


class LRUCache:
    def __init__(self, capacity):
        self.cap = capacity
        self.map = {}
        self.head, self.tail = _Node(), _Node()
        self.head.next, self.tail.prev = self.tail, self.head

    def _remove(self, node):
        node.prev.next, node.next.prev = node.next, node.prev

    def _push_front(self, node):
        node.prev, node.next = self.head, self.head.next
        self.head.next.prev = node
        self.head.next = node

    def get(self, key):
        node = self.map.get(key)
        if node is None:
            return -1
        self._remove(node)
        self._push_front(node)
        return node.val

    def put(self, key, value):
        if self.cap <= 0:
            return
        if key in self.map:
            self._remove(self.map[key])
        node = self.map[key] = _Node(key, value)
        self._push_front(node)
        if len(self.map) > self.cap:
            lru = self.tail.prev
            self._remove(lru)
            del self.map[lru.key]


class LFUCache:
    def __init__(self, capacity):
        self.cap = capacity
        self.vals = {}
        self.freq = {}
        self.buckets = defaultdict(OrderedDict)
        self.min_freq = 0

    def _touch(self, key):
        f = self.freq[key]
        del self.buckets[f][key]
        if not self.buckets[f]:
            del self.buckets[f]
            if self.min_freq == f:
                self.min_freq = f + 1
        self.freq[key] = f + 1
        self.buckets[f + 1][key] = None

    def get(self, key):
        if key not in self.vals:
            return -1
        self._touch(key)
        return self.vals[key]

    def put(self, key, value):
        if self.cap <= 0:
            return
        if key in self.vals:
            self.vals[key] = value
            self._touch(key)
            return
        if len(self.vals) >= self.cap:
            old, _ = self.buckets[self.min_freq].popitem(last=False)
            if not self.buckets[self.min_freq]:
                del self.buckets[self.min_freq]
            del self.vals[old]
            del self.freq[old]
        self.vals[key] = value
        self.freq[key] = 1
        self.buckets[1][key] = None
        self.min_freq = 1


class MinStack:
    def __init__(self):
        self.stack = []

    def push(self, x):
        self.stack.append((x, min(x, self.stack[-1][1]) if self.stack else x))

    def pop(self):
        self.stack.pop()

    def top(self):
        return self.stack[-1][0]

    def get_min(self):
        return self.stack[-1][1]


_END = object()


class PeekingIterator:
    def __init__(self, iterable):
        self.it = iter(iterable)
        self._next = next(self.it, _END)

    def peek(self):
        return self._next

    def next(self):
        val = self._next
        self._next = next(self.it, _END)
        return val

    def has_next(self):
        return self._next is not _END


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


def compress(values):
    rank = {v: i for i, v in enumerate(sorted(set(values)))}
    return [rank[v] for v in values]


def reservoir_sample(stream, k, rng):
    sample = []
    for i, x in enumerate(stream):
        if i < k:
            sample.append(x)
        else:
            j = rng.randint(0, i)
            if j < k:
                sample[j] = x
    return sample


def fisher_yates(arr, rng):
    a = list(arr)
    for i in range(len(a) - 1, 0, -1):
        j = rng.randint(0, i)
        a[i], a[j] = a[j], a[i]
    return a
