"""Processes for CPU-bound work: counting primes in parallel."""

from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor


def count_primes_below(limit: int) -> int:
    count = 0
    for n in range(2, limit):
        d = 2
        while d * d <= n:
            if n % d == 0:
                break
            d += 1
        else:
            count += 1
    return count


def count_primes_parallel(limits: list[int]) -> list[int]:
    with ProcessPoolExecutor() as pool:
        return list(pool.map(count_primes_below, limits))
