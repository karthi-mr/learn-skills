"""Bitmask and digit DP."""

from functools import cache


def tsp(dist):
    n = len(dist)
    if n == 1:
        return 0
    full = 1 << n
    inf = float("inf")
    dp = [[inf] * n for _ in range(full)]
    dp[1][0] = 0
    for mask in range(1, full, 2):
        row = dp[mask]
        for last in range(n):
            cur = row[last]
            if cur == inf:
                continue
            dl = dist[last]
            for nxt in range(n):
                if not mask >> nxt & 1:
                    nm = mask | (1 << nxt)
                    if cur + dl[nxt] < dp[nm][nxt]:
                        dp[nm][nxt] = cur + dl[nxt]
    return min(dp[full - 1][i] + dist[i][0] for i in range(1, n))


def count_distinct_digit_numbers(n):
    digits = list(map(int, str(n)))

    @cache
    def dp(pos, mask, tight, started):
        if pos == len(digits):
            return int(started)
        limit = digits[pos] if tight else 9
        total = 0
        for d in range(limit + 1):
            if started and mask >> d & 1:
                continue
            now = started or d != 0
            total += dp(pos + 1, mask | (1 << d) if now else mask, tight and d == limit, now)
        return total

    return dp(0, 0, True, False)
