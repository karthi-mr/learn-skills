"""Generators and iterators: Fibonacci, chunks, running averages, a countdown."""


def fibonacci_gen():
    a, b = 0, 1
    while True:
        yield a
        a, b = b, a + b


def chunked(iterable, size: int):
    batch = []
    for item in iterable:
        batch.append(item)
        if len(batch) == size:
            yield batch
            batch = []
    if batch:
        yield batch


def running_average(numbers):
    total = 0
    for i, n in enumerate(numbers, start=1):
        total += n
        yield total / i


class Countdown:
    def __init__(self, start: int):
        self.current = start

    def __iter__(self):
        return self

    def __next__(self):
        if self.current <= 0:
            raise StopIteration
        value = self.current
        self.current -= 1
        return value
