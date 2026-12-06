"""Health checking."""


class HealthChecker:
    def __init__(self, fall: int = 3, rise: int = 2):
        self._fall, self._rise = fall, rise
        self._healthy: dict[str, bool] = {}
        self._streak: dict[str, int] = {}

    def record(self, server: str, ok: bool) -> None:
        healthy = self._healthy.get(server, True)
        if ok == healthy:                      # result agrees with current state: reset streak
            self._streak[server] = 0
            return
        self._streak[server] = self._streak.get(server, 0) + 1
        if self._streak[server] >= (self._rise if not healthy else self._fall):
            self._healthy[server] = not healthy
            self._streak[server] = 0

    def is_healthy(self, server: str) -> bool:
        return self._healthy.get(server, True)

    def healthy(self, servers: list[str]) -> list[str]:
        return [s for s in servers if self.is_healthy(s)]
