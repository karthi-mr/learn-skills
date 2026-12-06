"""Number theory: GCD/LCM, a prime sieve, fast modular power."""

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
