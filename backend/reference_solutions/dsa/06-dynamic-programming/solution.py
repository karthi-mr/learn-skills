"""Phase 6 — DP Gauntlet (reference solution)."""
from bisect import bisect_left
from functools import cache


def rob(nums):
    prev2 = prev1 = 0
    for x in nums:
        prev2, prev1 = prev1, max(prev1, prev2 + x)
    return prev1


def coin_change(coins, amount):
    inf = float("inf")
    dp = [0] + [inf] * amount
    for a in range(1, amount + 1):
        best = inf
        for c in coins:
            if c <= a and dp[a - c] + 1 < best:
                best = dp[a - c] + 1
        dp[a] = best
    return dp[amount] if dp[amount] < inf else -1


def lis_length(nums):
    tails = []
    for x in nums:
        i = bisect_left(tails, x)
        if i == len(tails):
            tails.append(x)
        else:
            tails[i] = x
    return len(tails)


def edit_distance(a, b):
    m, n = len(a), len(b)
    prev = list(range(n + 1))
    for i in range(1, m + 1):
        cur = [i] + [0] * n
        ai = a[i - 1]
        for j in range(1, n + 1):
            if ai == b[j - 1]:
                cur[j] = prev[j - 1]
            else:
                cur[j] = 1 + min(prev[j], cur[j - 1], prev[j - 1])
        prev = cur
    return prev[n]


def can_partition(nums):
    total = sum(nums)
    if total % 2:
        return False
    reachable = 1
    for x in nums:
        reachable |= reachable << x
    return bool(reachable >> (total // 2) & 1)


def is_match(s, p):
    @cache
    def dp(i, j):
        if j == len(p):
            return i == len(s)
        first = i < len(s) and p[j] in (s[i], ".")
        if j + 1 < len(p) and p[j + 1] == "*":
            return dp(i, j + 2) or (first and dp(i + 1, j))
        return first and dp(i + 1, j + 1)

    return dp(0, 0)


def max_coins(nums):
    vals = [1] + nums + [1]
    n = len(vals)
    dp = [[0] * n for _ in range(n)]
    for length in range(2, n):
        for i in range(n - length):
            j = i + length
            vi, vj = vals[i], vals[j]
            row_i = dp[i]
            best = 0
            for k in range(i + 1, j):
                v = row_i[k] + vi * vals[k] * vj + dp[k][j]
                if v > best:
                    best = v
            row_i[j] = best
    return dp[0][n - 1]


def max_profit_k(prices, k):
    if not prices or k == 0:
        return 0
    if k >= len(prices) // 2:
        return sum(max(0, b - a) for a, b in zip(prices, prices[1:]))
    buy = [float("-inf")] * (k + 1)
    sell = [0] * (k + 1)
    for p in prices:
        for t in range(1, k + 1):
            if sell[t - 1] - p > buy[t]:
                buy[t] = sell[t - 1] - p
            if buy[t] + p > sell[t]:
                sell[t] = buy[t] + p
    return sell[k]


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
