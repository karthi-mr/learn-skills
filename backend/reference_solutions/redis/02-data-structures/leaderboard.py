"""Multi-board game leaderboard — see the brief for the exact keys and rules."""
from conn import get_client

r = get_client()
RECENT = 10


def add_player(pid: str, name: str, country: str) -> bool:
    if r.exists(f"player:{pid}"):
        return False
    r.hset(f"player:{pid}", mapping={"name": name, "country": country, "games": 0})
    return True


def record_score(board: str, pid: str, points: int) -> int:
    country = r.hget(f"player:{pid}", "country")
    if country is None:
        raise KeyError(pid)
    total = r.zincrby(f"lb:{board}", points, pid)
    r.hincrby(f"player:{pid}", "games", 1)
    r.lpush(f"player:{pid}:recent", points)
    r.ltrim(f"player:{pid}:recent", 0, RECENT - 1)
    r.sadd(f"player:{pid}:boards", board)
    r.sadd(f"lb:{board}:countries", country)
    return int(total)


def top(board: str, n: int = 10) -> list[dict]:
    rows = r.zrevrange(f"lb:{board}", 0, n - 1, withscores=True)
    return [{"rank": i, "pid": pid, "name": r.hget(f"player:{pid}", "name"), "score": int(score)}
            for i, (pid, score) in enumerate(rows, start=1)]


def rank(board: str, pid: str) -> int | None:
    position = r.zrevrank(f"lb:{board}", pid)
    return None if position is None else position + 1


def around(board: str, pid: str, k: int = 2) -> list[str]:
    position = r.zrevrank(f"lb:{board}", pid)
    if position is None:
        return []
    return r.zrevrange(f"lb:{board}", max(0, position - k), position + k)


def recent(pid: str) -> list[int]:
    return [int(x) for x in r.lrange(f"player:{pid}:recent", 0, -1)]


def countries(board: str) -> list[str]:
    return sorted(r.smembers(f"lb:{board}:countries"))


def remove_player(pid: str) -> bool:
    if not r.exists(f"player:{pid}"):
        return False
    for board in r.smembers(f"player:{pid}:boards"):
        r.zrem(f"lb:{board}", pid)
    r.delete(f"player:{pid}", f"player:{pid}:recent", f"player:{pid}:boards")
    return True
