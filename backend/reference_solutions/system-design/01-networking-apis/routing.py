"""A path router."""


def _segments(path: str) -> list[str]:
    if len(path) > 1:
        path = path.rstrip("/")
    return [s for s in path.split("/")][1:] if path != "/" else []


class Router:
    def __init__(self) -> None:
        self._routes: list[tuple[str, list[str], str]] = []

    def add(self, method: str, pattern: str, name: str) -> None:
        self._routes.append((method.upper(), _segments(pattern), name))

    @staticmethod
    def _match(pattern: list[str], parts: list[str]) -> dict[str, str] | None:
        if len(pattern) != len(parts):
            return None
        params: dict[str, str] = {}
        for p, s in zip(pattern, parts):
            if p.startswith("{") and p.endswith("}"):
                if not s:
                    return None
                params[p[1:-1]] = s
            elif p != s:
                return None
        return params

    def match(self, method: str, path: str) -> tuple[str, dict[str, str]] | None:
        parts = _segments(path)
        for m, pattern, name in self._routes:
            if m != method.upper():
                continue
            params = self._match(pattern, parts)
            if params is not None:
                return name, params
        return None

    def allowed_methods(self, path: str) -> list[str]:
        parts = _segments(path)
        return sorted({m for m, pattern, _ in self._routes if self._match(pattern, parts) is not None})
