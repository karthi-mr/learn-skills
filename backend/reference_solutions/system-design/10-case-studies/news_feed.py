"""A news feed."""

from collections import defaultdict


class NewsFeed:
    def __init__(self, celebrity_threshold: int = 1000):
        self._threshold = celebrity_threshold
        self._followers: dict[str, set[str]] = defaultdict(set)
        self._following: dict[str, set[str]] = defaultdict(set)
        self._posts: dict[str, list[tuple[float, str]]] = defaultdict(list)
        self._timelines: dict[str, list[tuple[float, str]]] = defaultdict(list)
        self._writes = 0

    def _is_celebrity(self, author: str) -> bool:
        return len(self._followers[author]) > self._threshold

    def follow(self, follower: str, author: str) -> None:
        self._followers[author].add(follower)
        self._following[follower].add(author)

    def post(self, author: str, post_id: str, ts: float) -> None:
        self._posts[author].append((ts, post_id))
        if not self._is_celebrity(author):
            for f in self._followers[author]:
                self._timelines[f].append((ts, post_id))
                self._writes += 1

    def feed(self, user: str, limit: int = 20) -> list[str]:
        items = set(self._timelines[user])
        for author in self._following[user]:
            if self._is_celebrity(author):
                items.update(self._posts[author])
        ordered = sorted(items, key=lambda p: (p[0], p[1]), reverse=True)
        return [pid for _, pid in ordered[:limit]]

    @property
    def fanout_writes(self) -> int:
        return self._writes
