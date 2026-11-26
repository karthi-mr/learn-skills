import heapq
from bisect import bisect_left, bisect_right
from collections import Counter, deque

MOD = 10**9 + 7


def gcd(a: int, b: int) -> int:
    while b:
        a, b = b, a % b
    return a


def lcm_of_list(nums: list[int]) -> int:
    result = 1
    for n in nums:
        result = result // gcd(result, n) * n
    return result


def primes_up_to(n: int) -> list[int]:
    if n < 2:
        return []
    sieve = bytearray([1]) * (n + 1)
    sieve[0] = sieve[1] = 0
    for p in range(2, int(n ** 0.5) + 1):
        if sieve[p]:
            sieve[p * p :: p] = bytes(len(range(p * p, n + 1, p)))
    return [i for i, ok in enumerate(sieve) if ok]


def mod_pow(base: int, exp: int, mod: int = MOD) -> int:
    result, base = 1, base % mod
    while exp:
        if exp & 1:
            result = result * base % mod
        base = base * base % mod
        exp >>= 1
    return result % mod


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
