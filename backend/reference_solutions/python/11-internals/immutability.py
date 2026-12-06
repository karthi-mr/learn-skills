"""Freezing and copying nested data."""

import copy


def deep_freeze(obj):
    if isinstance(obj, dict):
        return tuple(sorted((k, deep_freeze(v)) for k, v in obj.items()))
    if isinstance(obj, (list, tuple)):
        return tuple(deep_freeze(x) for x in obj)
    if isinstance(obj, (set, frozenset)):
        return frozenset(deep_freeze(x) for x in obj)
    return obj


def independent_copy(config: dict) -> dict:
    return copy.deepcopy(config)
