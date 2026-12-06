"""Base62 encoding."""

BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"


_B62_INDEX = {c: i for i, c in enumerate(BASE62)}


def base62_encode(n: int) -> str:
    if n < 0:
        raise ValueError("negative")
    chars = []
    while True:
        n, r = divmod(n, 62)
        chars.append(BASE62[r])
        if n == 0:
            return "".join(reversed(chars))


def base62_decode(s: str) -> int:
    if not s:
        raise ValueError("empty")
    n = 0
    for ch in s:
        if ch not in _B62_INDEX:
            raise ValueError(f"invalid character {ch!r}")
        n = n * 62 + _B62_INDEX[ch]
    return n
