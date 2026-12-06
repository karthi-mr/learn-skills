"""Binary search and its variations."""


def search_rotated(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[lo] <= nums[mid]:
            if nums[lo] <= target < nums[mid]:
                hi = mid - 1
            else:
                lo = mid + 1
        else:
            if nums[mid] < target <= nums[hi]:
                lo = mid + 1
            else:
                hi = mid - 1
    return -1


def _first_true(lo, hi, ok):
    while lo <= hi:
        mid = (lo + hi) // 2
        if ok(mid):
            hi = mid - 1
        else:
            lo = mid + 1
    return lo


def search_range(nums, target):
    n = len(nums)
    first = _first_true(0, n - 1, lambda i: nums[i] >= target)
    if first == n or nums[first] != target:
        return [-1, -1]
    last = _first_true(0, n - 1, lambda i: nums[i] > target) - 1
    return [first, last]


def min_ship_capacity(weights, days):
    def ok(cap):
        need, load = 1, 0
        for w in weights:
            if load + w > cap:
                need += 1
                load = 0
            load += w
        return need <= days
    return _first_true(max(weights), sum(weights), ok)
