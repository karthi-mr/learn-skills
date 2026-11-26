import copy
import dis


class Typed:
    def __init__(self, expected_type, *, positive=False):
        self.expected_type = expected_type
        self.positive = positive

    def __set_name__(self, owner, name):
        self.name = name
        self.storage = "_" + name

    def __get__(self, obj, objtype=None):
        if obj is None:
            return self
        return getattr(obj, self.storage)

    def __set__(self, obj, value):
        bad_bool = isinstance(value, bool) and self.expected_type is not bool
        if not isinstance(value, self.expected_type) or bad_bool:
            raise TypeError(f"{self.name} must be {self.expected_type.__name__}")
        if self.positive and value <= 0:
            raise ValueError(f"{self.name} must be positive")
        setattr(obj, self.storage, value)


class Product:
    name = Typed(str)
    price = Typed(float, positive=True)
    quantity = Typed(int)

    def __init__(self, name, price, quantity):
        self.name, self.price, self.quantity = name, price, quantity


class Point:
    __slots__ = ("x", "y")

    def __init__(self, x, y):
        self.x, self.y = x, y


class AttrDict(dict):
    def __getattr__(self, name):
        try:
            return self[name]
        except KeyError:
            raise AttributeError(name) from None

    def __setattr__(self, name, value):
        self[name] = value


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


def deep_freeze(obj):
    if isinstance(obj, dict):
        return tuple(sorted((k, deep_freeze(v)) for k, v in obj.items()))
    if isinstance(obj, (list, tuple)):
        return tuple(deep_freeze(x) for x in obj)
    if isinstance(obj, (set, frozenset)):
        return frozenset(deep_freeze(x) for x in obj)
    return obj


def independent_copy(config: dict) -> dict:
    return copy.deepcopy(config)


def opnames(func) -> list[str]:
    return [ins.opname for ins in dis.get_instructions(func)]
