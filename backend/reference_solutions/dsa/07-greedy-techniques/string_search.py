"""Pattern search with KMP."""


def kmp_search(text, pattern):
    m = len(pattern)
    if m == 0 or m > len(text):
        return []
    pi = [0] * m
    for i in range(1, m):
        k = pi[i - 1]
        while k and pattern[i] != pattern[k]:
            k = pi[k - 1]
        if pattern[i] == pattern[k]:
            k += 1
        pi[i] = k
    hits, k = [], 0
    for i, ch in enumerate(text):
        while k and ch != pattern[k]:
            k = pi[k - 1]
        if ch == pattern[k]:
            k += 1
        if k == m:
            hits.append(i - m + 1)
            k = pi[k - 1]
    return hits
