"""Pattern Gauntlet — six problems, six patterns. See the brief for each contract."""

from collections import deque


def longest_consecutive(nums: list[int]) -> int:
    values, best = set(nums), 0
    for x in values:
        if x - 1 not in values:               # x starts a run
            length = 1
            while x + length in values:
                length += 1
            best = max(best, length)
    return best


def three_sum_count(nums: list[int], target: int) -> int:
    nums, count = sorted(nums), 0
    for i in range(len(nums) - 2):
        if i > 0 and nums[i] == nums[i - 1]:
            continue
        lo, hi = i + 1, len(nums) - 1
        while lo < hi:
            total = nums[i] + nums[lo] + nums[hi]
            if total < target:
                lo += 1
            elif total > target:
                hi -= 1
            else:
                count += 1
                lo += 1
                while lo < hi and nums[lo] == nums[lo - 1]:
                    lo += 1
                hi -= 1
    return count


def min_window_sum(nums: list[int], target: int) -> int:
    left, window, best = 0, 0, 0
    for right, x in enumerate(nums):
        window += x
        while window >= target:
            size = right - left + 1
            best = size if best == 0 else min(best, size)
            window -= nums[left]
            left += 1
    return best


def next_greater(nums: list[int]) -> list[int]:
    answer, stack = [-1] * len(nums), []
    for i, x in enumerate(nums):
        while stack and nums[stack[-1]] < x:
            answer[stack.pop()] = x
        stack.append(i)
    return answer


def shortest_route(grid: list[str]) -> int:
    rows, cols = len(grid), len(grid[0]) if grid else 0
    start = next((r, c) for r in range(rows) for c in range(cols) if grid[r][c] == "S")
    queue, seen = deque([(start, 0)]), {start}
    while queue:
        (r, c), dist = queue.popleft()
        if grid[r][c] == "E":
            return dist
        for nr, nc in ((r + 1, c), (r - 1, c), (r, c + 1), (r, c - 1)):
            if 0 <= nr < rows and 0 <= nc < cols and grid[nr][nc] != "#" and (nr, nc) not in seen:
                seen.add((nr, nc))
                queue.append(((nr, nc), dist + 1))
    return -1


def _days_needed(weights: list[int], capacity: int) -> int:
    days, load = 1, 0
    for w in weights:
        if load + w > capacity:
            days, load = days + 1, 0
        load += w
    return days


def min_ship_capacity(weights: list[int], days: int) -> int:
    lo, hi = max(weights), sum(weights)
    while lo < hi:
        mid = (lo + hi) // 2
        if _days_needed(weights, mid) <= days:
            hi = mid
        else:
            lo = mid + 1
    return lo
