"""Generating subsets, permutations, combinations and parentheses."""


def subsets_with_dup(nums):
    nums = sorted(nums)
    res = []

    def bt(start, path):
        res.append(path[:])
        for i in range(start, len(nums)):
            if i > start and nums[i] == nums[i - 1]:
                continue
            path.append(nums[i])
            bt(i + 1, path)
            path.pop()

    bt(0, [])
    return sorted(res)


def unique_permutations(nums):
    nums = sorted(nums)
    used = [False] * len(nums)
    res = []

    def bt(path):
        if len(path) == len(nums):
            res.append(path[:])
            return
        for i in range(len(nums)):
            if used[i] or (i > 0 and nums[i] == nums[i - 1] and not used[i - 1]):
                continue
            used[i] = True
            path.append(nums[i])
            bt(path)
            path.pop()
            used[i] = False

    bt([])
    return res


def combination_sum(candidates, target):
    cands = sorted(set(candidates))
    res = []

    def bt(start, path, remaining):
        if remaining == 0:
            res.append(path[:])
            return
        for i in range(start, len(cands)):
            if cands[i] > remaining:
                break
            path.append(cands[i])
            bt(i, path, remaining - cands[i])
            path.pop()

    bt(0, [], target)
    return sorted(res)


def generate_parentheses(n):
    res = []

    def bt(s, open_, close):
        if len(s) == 2 * n:
            res.append(s)
            return
        if open_ < n:
            bt(s + "(", open_ + 1, close)
        if close < open_:
            bt(s + ")", open_, close + 1)

    bt("", 0, 0)
    return sorted(res)
