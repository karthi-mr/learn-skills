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


def n_queens_count(n):
    cols, diag, anti = set(), set(), set()

    def bt(r):
        if r == n:
            return 1
        total = 0
        for c in range(n):
            if c in cols or r - c in diag or r + c in anti:
                continue
            cols.add(c); diag.add(r - c); anti.add(r + c)
            total += bt(r + 1)
            cols.remove(c); diag.remove(r - c); anti.remove(r + c)
        return total

    return bt(0)


def solve_sudoku(board):
    rows = [set() for _ in range(9)]
    cols = [set() for _ in range(9)]
    boxes = [set() for _ in range(9)]
    empty = []
    for r in range(9):
        for c in range(9):
            v = board[r][c]
            if v == ".":
                empty.append((r, c))
            else:
                rows[r].add(v); cols[c].add(v); boxes[r // 3 * 3 + c // 3].add(v)
    digits = set("123456789")

    def bt():
        if not empty:
            return True
        # MRV: pick the empty cell with the fewest candidates
        best_i, best_opts = -1, None
        for i, (r, c) in enumerate(empty):
            opts = digits - rows[r] - cols[c] - boxes[r // 3 * 3 + c // 3]
            if best_opts is None or len(opts) < len(best_opts):
                best_i, best_opts = i, opts
                if len(opts) <= 1:
                    break
        r, c = empty.pop(best_i)
        b = r // 3 * 3 + c // 3
        for v in best_opts:
            board[r][c] = v
            rows[r].add(v); cols[c].add(v); boxes[b].add(v)
            if bt():
                return True
            rows[r].remove(v); cols[c].remove(v); boxes[b].remove(v)
        board[r][c] = "."
        empty.insert(best_i, (r, c))
        return False

    bt()


def word_exists(board, word):
    R, C = len(board), len(board[0])
    from collections import Counter
    have = Counter(ch for row in board for ch in row)
    if any(have[ch] < cnt for ch, cnt in Counter(word).items()):
        return False

    def dfs(r, c, i):
        if i == len(word):
            return True
        if not (0 <= r < R and 0 <= c < C) or board[r][c] != word[i]:
            return False
        tmp, board[r][c] = board[r][c], "#"
        found = dfs(r + 1, c, i + 1) or dfs(r - 1, c, i + 1) or dfs(r, c + 1, i + 1) or dfs(r, c - 1, i + 1)
        board[r][c] = tmp
        return found

    return any(dfs(r, c, 0) for r in range(R) for c in range(C))


def my_pow(x, n):
    if n < 0:
        return 1 / my_pow(x, -n)
    result = 1.0
    while n:
        if n & 1:
            result *= x
        x *= x
        n >>= 1
    return result


def count_inversions(nums):
    def sort_count(arr):
        if len(arr) <= 1:
            return arr, 0
        mid = len(arr) // 2
        left, a = sort_count(arr[:mid])
        right, b = sort_count(arr[mid:])
        merged, i, j, inv = [], 0, 0, a + b
        while i < len(left) and j < len(right):
            if left[i] <= right[j]:
                merged.append(left[i]); i += 1
            else:
                merged.append(right[j]); j += 1
                inv += len(left) - i
        merged.extend(left[i:]); merged.extend(right[j:])
        return merged, inv
    return sort_count(list(nums))[1]
