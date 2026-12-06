"""Backtracking on boards: N-Queens, Sudoku, word search."""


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
