"""Small utilities: safe division, *args/**kwargs summaries."""


def safe_divide(a: float, b: float, *, default=None):
    return default if b == 0 else a / b


def summarize(*numbers: float, precision: int = 2) -> dict:
    if not numbers:
        return {"count": 0, "total": 0, "mean": None}
    total = sum(numbers)
    return {"count": len(numbers), "total": total, "mean": round(total / len(numbers), precision)}
