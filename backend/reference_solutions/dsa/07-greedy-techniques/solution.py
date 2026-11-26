"""Phase 7 — Greedy & Techniques Arsenal (reference solution)."""
import heapq

MOD = 1_000_000_007


def erase_overlap_intervals(intervals):
    kept, end = 0, float("-inf")
    for s, e in sorted(intervals, key=lambda iv: iv[1]):
        if s >= end:
            kept += 1
            end = e
    return len(intervals) - kept


def can_complete_circuit(gas, cost):
    if sum(gas) < sum(cost):
        return -1
    start = tank = 0
    for i in range(len(gas)):
        tank += gas[i] - cost[i]
        if tank < 0:
            start, tank = i + 1, 0
    return start


def min_jumps(nums):
    jumps = cur_end = farthest = 0
    for i in range(len(nums) - 1):
        farthest = max(farthest, i + nums[i])
        if i == cur_end:
            jumps += 1
            cur_end = farthest
            if cur_end >= len(nums) - 1:
                break
    return jumps


def merge_intervals(intervals):
    out = []
    for s, e in sorted(intervals):
        if out and s <= out[-1][1]:
            out[-1][1] = max(out[-1][1], e)
        else:
            out.append([s, e])
    return out


def min_meeting_rooms(intervals):
    ends = []
    for s, e in sorted(intervals):
        if ends and ends[0] <= s:
            heapq.heapreplace(ends, e)
        else:
            heapq.heappush(ends, e)
    return len(ends)


def largest_rectangle(heights):
    stack, best = [], 0
    hs = heights + [0]
    for i, h in enumerate(hs):
        while stack and hs[stack[-1]] >= h:
            height = hs[stack.pop()]
            left = stack[-1] + 1 if stack else 0
            best = max(best, height * (i - left))
        stack.append(i)
    return best


def single_number_ii(nums):
    result = 0
    for i in range(32):
        if sum(n >> i & 1 for n in nums) % 3:
            result |= 1 << i
    return result - (1 << 32) if result >= 1 << 31 else result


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
