"""Run-length compression."""


def compress(values):
    rank = {v: i for i, v in enumerate(sorted(set(values)))}
    return [rank[v] for v in values]
