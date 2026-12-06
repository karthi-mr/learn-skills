"""Two-dimensional DP: edit distance, regex matching, bursting balloons, stock trades."""

from functools import cache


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
