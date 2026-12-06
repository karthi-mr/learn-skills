"""Primes and nCr modulo a prime."""

MOD = 1_000_000_007


def count_primes(n):
    if n < 3:
        return 0
    is_prime = bytearray([1]) * n
    is_prime[0] = is_prime[1] = 0
    for p in range(2, int(n ** 0.5) + 1):
        if is_prime[p]:
            is_prime[p * p::p] = bytes(len(range(p * p, n, p)))
    return sum(is_prime)


_fact = [1]


_inv = [1]


def _ensure(n):
    if len(_fact) > n:
        return
    start = len(_fact)
    _fact.extend([0] * (n + 1 - start))
    for i in range(start, n + 1):
        _fact[i] = _fact[i - 1] * i % MOD
    inv = [0] * (n + 1)
    inv[n] = pow(_fact[n], MOD - 2, MOD)
    for i in range(n, 0, -1):
        inv[i - 1] = inv[i] * i % MOD
    _inv[:] = inv


def ncr_mod(n, k):
    if k < 0 or k > n:
        return 0
    _ensure(n)
    return _fact[n] * _inv[k] % MOD * _inv[n - k] % MOD
