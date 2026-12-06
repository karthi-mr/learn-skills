"""A validating descriptor and the class that uses it."""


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
