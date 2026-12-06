"""A min-stack and a peeking iterator."""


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
