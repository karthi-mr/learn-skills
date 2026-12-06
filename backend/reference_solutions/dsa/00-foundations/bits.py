"""Bit manipulation."""


def count_set_bits(n: int) -> int:
    count = 0
    while n:
        n &= n - 1
        count += 1
    return count


def is_power_of_two(n: int) -> bool:
    return n > 0 and n & (n - 1) == 0


def single_number(nums: list[int]) -> int:
    x = 0
    for v in nums:
        x ^= v
    return x
