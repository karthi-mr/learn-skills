def dedupe(items: list) -> list:
    return list(dict.fromkeys(items))


def chunk(items: list, size: int) -> list[list]:
    if size < 1:
        raise ValueError("size must be >= 1")
    return [items[i : i + size] for i in range(0, len(items), size)]


def word_frequencies(text: str) -> dict[str, int]:
    counts: dict[str, int] = {}
    for raw in text.split():
        word = raw.strip(".,!?;:'\"").lower()
        if word:
            counts[word] = counts.get(word, 0) + 1
    return counts


def top_words(text: str, n: int) -> list[tuple[str, int]]:
    return sorted(word_frequencies(text).items(), key=lambda p: (-p[1], p[0]))[:n]


def invert(mapping: dict) -> dict:
    out: dict = {}
    for key, value in mapping.items():
        out.setdefault(value, []).append(key)
    return {v: sorted(keys) for v, keys in out.items()}


def merge_inventories(a: dict[str, int], b: dict[str, int]) -> dict[str, int]:
    totals = dict(a)
    for item, qty in b.items():
        totals[item] = totals.get(item, 0) + qty
    return {k: v for k, v in totals.items() if v != 0}


def common_elements(*lists: list) -> list:
    if not lists:
        return []
    return sorted(set.intersection(*map(set, lists)))


def transpose(matrix: list[list]) -> list[list]:
    return [list(col) for col in zip(*matrix)]


def group_by_length(words: list[str]) -> dict[int, list[str]]:
    groups: dict[int, list[str]] = {}
    for w in words:
        groups.setdefault(len(w), []).append(w)
    return {k: groups[k] for k in sorted(groups)}
