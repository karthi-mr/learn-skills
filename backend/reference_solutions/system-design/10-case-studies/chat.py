"""A chat service."""

from collections import defaultdict


class ChatService:
    def __init__(self) -> None:
        self._messages: dict[str, list[tuple[int, str, str]]] = defaultdict(list)
        self._client_ids: dict[tuple[str, str], int] = {}
        self._read: dict[tuple[str, str], int] = defaultdict(int)

    def send(self, conv: str, sender: str, text: str, client_id: str) -> int:
        if (conv, client_id) in self._client_ids:
            return self._client_ids[(conv, client_id)]
        seq = len(self._messages[conv]) + 1
        self._messages[conv].append((seq, sender, text))
        self._client_ids[(conv, client_id)] = seq
        return seq

    def history(self, conv: str, after_seq: int = 0, limit: int = 50) -> list[tuple[int, str, str]]:
        return [m for m in self._messages.get(conv, []) if m[0] > after_seq][:limit]

    def mark_read(self, conv: str, user: str, seq: int) -> None:
        self._read[(conv, user)] = max(self._read[(conv, user)], seq)

    def unread(self, conv: str, user: str) -> int:
        pos = self._read.get((conv, user), 0)
        return sum(1 for seq, sender, _ in self._messages.get(conv, []) if seq > pos and sender != user)
