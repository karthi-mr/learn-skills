"""Load Balancer Lab — reference solution."""
import math
import random


class NoHealthyServer(Exception):
    pass


class RoundRobin:
    def __init__(self, servers: list[str]):
        self._servers = list(servers)
        self._down: set[str] = set()
        self._i = 0

    def mark_down(self, server: str) -> None:
        self._down.add(server)

    def mark_up(self, server: str) -> None:
        self._down.discard(server)

    def next(self) -> str:
        for _ in range(len(self._servers)):
            server = self._servers[self._i % len(self._servers)]
            self._i = (self._i + 1) % len(self._servers)
            if server not in self._down:
                return server
        raise NoHealthyServer("all servers are down")


class SmoothWeightedRoundRobin:
    def __init__(self, weights: dict[str, int]):
        self._weights = dict(weights)
        self._current = {s: 0 for s in weights}
        self._total = sum(weights.values())

    def next(self) -> str:
        best = None
        for server, weight in self._weights.items():
            self._current[server] += weight
            if best is None or self._current[server] > self._current[best]:
                best = server
        self._current[best] -= self._total
        return best


class LeastConnections:
    def __init__(self, servers: list[str]):
        self._servers = list(servers)
        self._active = {s: 0 for s in servers}

    def acquire(self) -> str:
        server = min(self._servers, key=lambda s: self._active[s])
        self._active[server] += 1
        return server

    def release(self, server: str) -> None:
        if server not in self._active:
            raise ValueError(f"unknown server {server!r}")
        self._active[server] = max(0, self._active[server] - 1)

    def active(self, server: str) -> int:
        return self._active[server]


def power_of_two_choices(load: dict[str, int], rng: random.Random) -> str:
    if not load:
        raise ValueError("no servers")
    if len(load) == 1:
        return next(iter(load))
    a, b = rng.sample(sorted(load), 2)
    return b if load[b] < load[a] else a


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


def desired_replicas(current: int, metric: float, target: float, minimum: int = 1, maximum: int = 100,
                     tolerance: float = 0.1) -> int:
    if target <= 0:
        raise ValueError("target must be > 0")
    if minimum > maximum:
        raise ValueError("minimum must be <= maximum")
    if current == 0:
        return minimum
    ratio = metric / target
    wanted = current if abs(ratio - 1) <= tolerance else math.ceil(current * ratio)
    return max(minimum, min(maximum, wanted))
