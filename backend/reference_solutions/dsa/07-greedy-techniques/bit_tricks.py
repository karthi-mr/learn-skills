"""Bit tricks."""


def single_number_ii(nums):
    result = 0
    for i in range(32):
        if sum(n >> i & 1 for n in nums) % 3:
            result |= 1 << i
    return result - (1 << 32) if result >= 1 << 31 else result
