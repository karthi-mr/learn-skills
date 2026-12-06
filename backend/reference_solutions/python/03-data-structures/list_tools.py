"""List helpers: de-duplicating, chunking, common elements, transposing."""


def dedupe(items: list) -> list:
    return list(dict.fromkeys(items))


def chunk(items: list, size: int) -> list[list]:
    if size < 1:
        raise ValueError("size must be >= 1")
    return [items[i : i + size] for i in range(0, len(items), size)]


def common_elements(*lists: list) -> list:
    if not lists:
        return []
    return sorted(set.intersection(*map(set, lists)))


def transpose(matrix: list[list]) -> list[list]:
    return [list(col) for col in zip(*matrix)]
