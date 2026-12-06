# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   descriptors.py         A validating descriptor and the class that uses it
#   special_attrs.py       __slots__ and attribute access hooks
#   metaclasses.py         Class creation: a plugin registry, classes made with type()
#   immutability.py        Freezing and copying nested data
#   bytecode.py            Looking at a function's bytecode

from descriptors import Typed, Product
from special_attrs import Point, AttrDict
from metaclasses import Plugin, make_class
from immutability import deep_freeze, independent_copy
from bytecode import opnames

__all__ = [
    "Typed",
    "Product",
    "Point",
    "AttrDict",
    "Plugin",
    "make_class",
    "deep_freeze",
    "independent_copy",
    "opnames",
]
