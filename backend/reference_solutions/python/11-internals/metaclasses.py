"""Class creation: a plugin registry, classes made with type()."""


class Plugin:
    registry: dict = {}

    def __init_subclass__(cls, *, name: str, **kwargs):
        super().__init_subclass__(**kwargs)
        if name in Plugin.registry:
            raise TypeError(f"duplicate plugin name {name!r}")
        cls.plugin_name = name
        Plugin.registry[name] = cls


def make_class(name: str, fields: list[str]) -> type:
    def __init__(self, **kwargs):
        missing = [f for f in fields if f not in kwargs]
        if missing:
            raise TypeError(f"missing fields: {missing}")
        for f in fields:
            setattr(self, f, kwargs[f])

    def __repr__(self):
        return f"{name}(" + ", ".join(f"{f}={getattr(self, f)!r}" for f in fields) + ")"

    return type(name, (), {"__init__": __init__, "__repr__": __repr__})
