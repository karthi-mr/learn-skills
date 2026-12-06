"""Role-based access control."""


class Rbac:
    def __init__(self, roles: dict[str, set[str]]):
        self._roles = {name: set(perms) for name, perms in roles.items()}
        self._users: dict[str, set[str]] = {}

    def assign(self, user: str, role: str) -> None:
        if role not in self._roles:
            raise KeyError(role)
        self._users.setdefault(user, set()).add(role)

    def revoke(self, user: str, role: str) -> None:
        self._users.get(user, set()).discard(role)

    @staticmethod
    def _grants(granted: str, wanted: str) -> bool:
        if granted == "*" or granted == wanted:
            return True
        return granted.endswith(":*") and wanted.startswith(granted[:-1])

    def can(self, user: str, permission: str) -> bool:
        return any(self._grants(p, permission) for role in self._users.get(user, ()) for p in self._roles[role])
