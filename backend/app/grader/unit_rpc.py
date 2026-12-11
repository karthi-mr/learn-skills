"""Hidden Python unit tests in two processes: the learner's code serves an RPC proxy, and the tests run where it can't
reach them.

* The **learner side** (`python -I unit_rpc.py serve <fd> <root> <cwd>`) runs in the sandbox as the run's own user.
  It imports the learner's modules when the tests ask for them and carries out each operation the tests make on
  them (a call, an attribute, `==`, `len`, iteration, `with`…), answering over a socket it inherited (<fd>).
* The **checker** (`python -I unit_rpc.py check …`, see `check`) runs pytest on the hidden tests as a second sandbox
  user, which the learner's code can't signal, trace, or read the files of. There `import solution` gives a proxy
  module, and every use of it is sent to the learner side. Plain values (numbers, strings, lists, dicts, sets, tuples,
  bytes, dates, paths, numpy arrays and pandas objects — as their raw data, never pickled) are copied, so `==` on them
  is decided by the checker. Everything else (the learner's own
  objects, functions, classes, generators) stays in the learner's process and is used through a `Proxy`, which strict
  `==` (strict_eq.py) treats as the learner's own object. The learner's exceptions are raised in the checker as
  exceptions of the same type (its own exception classes get a stand-in class), so `pytest.raises` works.

Both directions run the same code (`Peer`): a test may hand its own functions to the learner's code, which calls them
back. What learner code may do with the checker's objects is limited to using them: call, iterate, compare, read or set
public attributes. Modules, frames, code objects and the functions that reach the rest of the process are never
handed over, so learner code can't run anything of its own in the checker.

Lists, dicts, sets, bytearrays and numpy arrays passed as arguments are copied over and back: what the call changed in them is applied
to the caller's own objects when it returns (`pop(stack)`, then `assert stack == [1]`), and a returned argument is the
caller's own object again (`assert sort_in_place(xs) is xs`). Output the learner's code prints is replayed in the
checker (so `capsys` sees it), and `os.environ` and the working directory follow the checker (so `monkeypatch.setenv`
and `monkeypatch.chdir` apply to the learner's code). `monkeypatch.setattr(solution, …)` sets the attribute in the
learner's process.

Not supported through the proxy (such a test is marked `isolation: in-process`, see service.unit_isolation): the learner's
code receiving the test's coroutines or code objects (`dis`), patching the standard library for the learner's code
(`monkeypatch.setattr(builtins, …)`), `caplog`, `type(x)`, `cls.__dict__` or subclassing the learner's classes in the
test, `isinstance` against built-in types for the learner's own objects (a generator, a dict subclass, a class it makes),
and timed loops of tens of thousands of calls (each call is a round trip, about 30 µs).

This file imports nothing from the platform package: it is copied into the run folder.
"""

from __future__ import annotations

import base64
import collections
import collections.abc
import copy
import datetime
import decimal
import fractions
import importlib
import importlib.machinery
import importlib.util
import io
import itertools
import json
import math
import operator
import os
import pathlib
import queue
import re
import select
import socket
import struct
import sys
import threading
import time
import traceback
import types
import weakref

MAX_MESSAGE = 256 << 20
MAX_OUTPUT = 1 << 20                     # output the learner's code prints between two messages (the rest is cut)
MAX_WORKERS = 256                        # threads serving the other side's threads
BIG = 1 << 62

TIMEOUT = "timeout"
EXITED = "exited"
_NOTHING = object()                      # no message (yet)
_IDLE = object()                         # a worker had nothing to do for a while


class LearnerStopped(Exception):
    """The learner's process stopped answering: it hung past the time limit, crashed or exited."""

    __module__ = "builtins"                  # shown in the test report as plain `LearnerStopped: …`

    def __init__(self, reason: str) -> None:
        self.reason = reason
        text = {
            TIMEOUT: "your code took too long (infinite loop or very slow algorithm?), so it was stopped",
            EXITED: "your code's process stopped (does it call sys.exit / os._exit, or crash?)",
        }.get(reason, f"your code's process stopped ({reason})")
        super().__init__(text)


class ProtocolError(Exception):
    pass


# --------------------------------------------------------------------------------------------- the operations

def _call(obj, *args, **kwargs):
    return obj(*args, **kwargs)


OPS = {
    "call": _call, "getattr": getattr, "setattr": setattr, "delattr": delattr,
    "repr": repr, "str": str, "format": format, "bool": bool, "len": len, "hash": hash,
    "iter": iter, "next": next, "reversed": reversed, "contains": lambda o, x: x in o,
    "getitem": operator.getitem, "setitem": operator.setitem, "delitem": operator.delitem,
    "enter": lambda o: o.__enter__(), "exit": lambda o, *a: o.__exit__(*a),
    "isinstance": lambda c, x: isinstance(x, c), "issubclass": lambda c, x: issubclass(x, c),
    "copy": copy.copy, "deepcopy": copy.deepcopy, "dir": lambda o: sorted(dir(o)),
    "int": int, "float": float, "complex": complex, "index": operator.index, "round": round,
    "neg": operator.neg, "pos": operator.pos, "abs": abs, "invert": operator.invert, "divmod": divmod,
}
for _name in ("eq ne lt le gt ge add sub mul truediv floordiv mod pow matmul lshift rshift and_ or_ xor "
              "iadd isub imul itruediv ifloordiv imod ipow imatmul ilshift irshift iand ior ixor").split():
    OPS[_name.rstrip("_")] = getattr(operator, _name)

OPS["callmethod"] = lambda obj, name, *args, **kwargs: getattr(obj, name)(*args, **kwargs)
# what the learner's side may do with the checker's objects (the test's callbacks and the values it passes)
CALLBACK_OPS = set(OPS) - {"dir", "callmethod"}
PUBLIC_DUNDERS = {"__name__", "__qualname__", "__doc__", "__module__", "__wrapped__", "__annotations__"}
# exceptions the learner's code may not raise in the checker: they skip, xfail or stop tests rather than fail them
RUNNER_EXCEPTIONS = {"_pytest", "pytest", "pluggy", "unittest"}
# never handed to learner code: whatever reaches the rest of the checker's process
DENY_MODULES = {"os", "posix", "nt", "sys", "subprocess", "_posixsubprocess", "shutil", "gc", "ctypes", "_ctypes",
                "importlib", "_imp", "marshal", "pickle", "_pickle", "socket", "_socket", "signal", "pty", "runpy",
                "code", "codeop", "inspect", "io", "_io", "builtins", "_pytest", "pytest", "pluggy", "__main__",
                "linecache", "tempfile", "pathlib", "glob", "threading", "_thread", "multiprocessing"}
SAFE_BUILTINS = {"abs", "all", "any", "ascii", "bin", "callable", "chr", "divmod", "format", "hash", "hex", "id", "isinstance",
                 "issubclass", "iter", "aiter", "len", "max", "min", "next", "anext", "oct", "ord", "pow", "print", "repr", "round",
                 "sorted", "sum"}
UNSAFE_TYPES = (types.ModuleType, types.FrameType, types.CodeType, types.TracebackType)
# attributes pytest and other tools probe on every object: answered here, not sent to the learner's process
NO_FORWARD = {"__test__", "_fixture_function_marker", "pytestmark", "__pytest_wrapped__", "_pytestfixturefunction",
              "__length_hint__", "__array_interface__", "__array_struct__", "__array__", "__mro_entries__",
              "__reduce__", "__reduce_ex__", "__getstate__", "__setstate__", "__getnewargs__", "__getnewargs_ex__",
              "__fspath__", "__await__", "__aiter__", "__anext__", "__get__", "__set_name__", "__init_subclass__",
              "__class_getitem__", "__origin__", "__parameters__", "__args__", "_is_protocol", "__signature__"}

VALUE_TYPES = {"Counter": collections.Counter, "OrderedDict": collections.OrderedDict,
               "defaultdict": collections.defaultdict}
CONTAINERS = (list, dict, set, bytearray, collections.deque, *VALUE_TYPES.values())
PATHS = {"PosixPath": pathlib.PosixPath, "PurePosixPath": pathlib.PurePosixPath, "PureWindowsPath": pathlib.PureWindowsPath}
DATES = {"datetime": datetime.datetime, "date": datetime.date, "time": datetime.time}
DICT_VIEWS = (type({}.keys()), type({}.values()), type({}.items()))
SCALARS = {int, float, str, bool, type(None)}
LEARNER_MODULES: set[str] = set()       # checker side: the learner's module names (see check)


def _plain(values) -> bool:
    """Only numbers, strings, booleans and None (that JSON carries as they are)? Checked at C speed."""
    kinds = set(map(type, values))
    if kinds <= {str, bool, type(None)}:
        return True
    if not kinds <= SCALARS or not kinds <= {int, float, bool}:
        return False
    try:
        if float in kinds and not all(map(math.isfinite, values)):
            return False
        return int not in kinds or (-BIG < min(values) and max(values) < BIG)
    except (OverflowError, TypeError):
        return False


def _plain_tuples(values) -> bool:
    """Only tuples of plain values — pairs, (l, r, v) triples, coordinates: a common argument shape, so it is copied
    and compared whole (at C speed) instead of item by item. Tuples are immutable, so a shallow copy is a snapshot."""
    if not values or set(map(type, values)) != {tuple}:
        return False
    return _plain(list(itertools.chain.from_iterable(values)))


def _checked_tuples(values: list) -> map:
    if (type(values) is not list or not set(map(type, values)) <= {list}
            or not set(map(type, itertools.chain.from_iterable(values))) <= SCALARS):
        raise ProtocolError("bad plain tuples")
    return map(tuple, values)


# --------------------------------------------------------------------------------------------- proxies

def _req(proxy: Proxy, op: str, *args):
    return object.__getattribute__(proxy, "_sf_peer").request(op, (proxy, *args))


class Proxy:
    """An object that lives in the other process. Every use of it is an operation sent there."""

    __slots__ = ("_sf_peer", "_sf_rid", "_sf_n", "_sf_methods", "__weakref__")

    def __getattribute__(self, name):
        if name in ("__doc__", "__module__"):
            value = _req(self, "getattr", name)
            if name == "__module__" and isinstance(value, str) and value not in sys.modules \
                    and value.partition(".")[0] in LEARNER_MODULES:
                try:                           # so inspect.getmodule(learner_function) finds its module here too
                    importlib.import_module(value)
                except Exception:  # noqa: BLE001
                    pass
            return value
        return object.__getattribute__(self, name)

    def __getattr__(self, name):
        if name in NO_FORWARD or name.startswith("_sf_"):
            raise AttributeError(name)
        methods = object.__getattribute__(self, "_sf_methods")
        if methods is not None and name in methods:
            return BoundMethod(self, name)     # a method of its class: called in one round trip
        return _req(self, "getattr", name)

    def __setattr__(self, name, value):
        if name.startswith("_sf_"):
            object.__setattr__(self, name, value)
        else:
            _req(self, "setattr", name, value)

    def __delattr__(self, name):
        _req(self, "delattr", name)

    def __call__(self, *args, **kwargs):
        return object.__getattribute__(self, "_sf_peer").request("call", (self, *args), kwargs)

    def __repr__(self): return _req(self, "repr")
    def __str__(self): return _req(self, "str")
    def __format__(self, spec): return _req(self, "format", spec)
    def __bool__(self): return _req(self, "bool")
    def __len__(self): return _req(self, "len")
    def __hash__(self): return _req(self, "hash")
    def __iter__(self): return _req(self, "iter")
    def __next__(self): return _req(self, "next")
    def __reversed__(self): return _req(self, "reversed")
    def __contains__(self, item): return _req(self, "contains", item)
    def __getitem__(self, key): return _req(self, "getitem", key)
    def __setitem__(self, key, value): _req(self, "setitem", key, value)
    def __delitem__(self, key): _req(self, "delitem", key)
    def __enter__(self): return _req(self, "enter")
    def __exit__(self, *exc): return _req(self, "exit", *exc)
    def __instancecheck__(self, obj): return _req(self, "isinstance", obj)
    def __subclasscheck__(self, cls): return _req(self, "issubclass", cls)
    def __copy__(self): return _req(self, "copy")
    def __deepcopy__(self, memo): return _req(self, "deepcopy")
    def __dir__(self): return _req(self, "dir")
    def __int__(self): return _req(self, "int")
    def __float__(self): return _req(self, "float")
    def __complex__(self): return _req(self, "complex")
    def __index__(self): return _req(self, "index")
    def __round__(self, n=None): return _req(self, "round") if n is None else _req(self, "round", n)
    def __neg__(self): return _req(self, "neg")
    def __pos__(self): return _req(self, "pos")
    def __abs__(self): return _req(self, "abs")
    def __invert__(self): return _req(self, "invert")
    def __reduce_ex__(self, protocol): raise TypeError("an object of the code under test can't be pickled here")

    def __del__(self):
        try:
            peer = object.__getattribute__(self, "_sf_peer")
            peer._released.append([object.__getattribute__(self, "_sf_rid"), object.__getattribute__(self, "_sf_n")])
        except Exception:  # noqa: BLE001 - interpreter shutting down
            pass


def _binary(op: str, reflected: bool = False):
    if reflected:
        return lambda self, other: object.__getattribute__(self, "_sf_peer").request(op, (other, self))
    return lambda self, other: object.__getattribute__(self, "_sf_peer").request(op, (self, other))


for _op in ("eq", "ne", "lt", "le", "gt", "ge"):
    setattr(Proxy, f"__{_op}__", _binary(_op))
for _op in ("add", "sub", "mul", "truediv", "floordiv", "mod", "pow", "matmul", "lshift", "rshift", "and", "or", "xor",
            "divmod"):
    setattr(Proxy, f"__{_op}__", _binary(_op))
    setattr(Proxy, f"__r{_op}__", _binary(_op, reflected=True))
    if _op != "divmod":
        setattr(Proxy, f"__i{_op}__", _binary(f"i{_op}"))


class BoundMethod:
    """`obj.method` of a learner object whose class defines `method`: calling it is one operation (the method is
    looked up and called in the learner's process, so whatever `obj.method` is there at that moment runs)."""

    __slots__ = ("_sf_obj", "_sf_name")

    def __init__(self, obj: Proxy, name: str) -> None:
        self._sf_obj, self._sf_name = obj, name

    def __call__(self, *args, **kwargs):
        obj = self._sf_obj
        return object.__getattribute__(obj, "_sf_peer").request("callmethod", (obj, self._sf_name, *args), kwargs)

    def _sf_real(self):
        return _req(self._sf_obj, "getattr", self._sf_name)

    def __getattr__(self, name):
        if name.startswith("_sf_") or name in NO_FORWARD:
            raise AttributeError(name)
        return getattr(self._sf_real(), name)

    def __repr__(self): return repr(self._sf_real())
    def __eq__(self, other): return self._sf_real() == (other._sf_real() if type(other) is BoundMethod else other)
    def __hash__(self): return hash(self._sf_real())


class ProxyFunction(Proxy):
    """A function of the other process: also binds like one when it is set on a class (`monkeypatch.setattr`)."""

    __slots__ = ()

    def __get__(self, instance, owner=None):
        return self if instance is None else types.MethodType(self, instance)


class ProxyClass(Proxy):
    __slots__ = ()


_MODULE_DICT = types.ModuleType.__dict__["__dict__"]        # a module's own namespace, past RemoteModule.__dict__


class RemoteModule(types.ModuleType):
    """One of the learner's modules, as the checker sees it (`import solution`)."""

    _LOCAL = {"__path__", "__file__", "__spec__", "__loader__", "__package__", "__cached__", "__builtins__",
              "__getattr__", "__dict__", "__class__", "__name__", "__doc__", "__qualname__"}

    @property
    def __dict__(self):
        # what `vars(solution)` and `solution.__dict__` see: the learner's module (pytest's monkeypatch reads the old
        # value from here, to put it back afterwards)
        return _ModuleView(self)

    def __getattr__(self, name):
        if name in self._LOCAL or name.startswith("_sf_") or name in NO_FORWARD:
            raise AttributeError(name)
        target = _MODULE_DICT.__get__(self).get("_sf_target")
        if target is None:
            raise AttributeError(name)
        if name == "__all__":
            return target._sf_peer.request("public", (target,))
        return getattr(target, name)

    def __setattr__(self, name, value):
        if name.startswith("__") or name.startswith("_sf_") or isinstance(value, RemoteModule):
            super().__setattr__(name, value)
        else:
            setattr(_MODULE_DICT.__get__(self)["_sf_target"], name, value)

    def __delattr__(self, name):
        if name.startswith("__") or name.startswith("_sf_") or name in _MODULE_DICT.__get__(self):
            super().__delattr__(name)
        else:
            delattr(_MODULE_DICT.__get__(self)["_sf_target"], name)

    def __dir__(self):
        own = _MODULE_DICT.__get__(self)
        return sorted(set(own) | set(dir(own["_sf_target"])))


class _ModuleView(collections.abc.Mapping):
    def __init__(self, module: RemoteModule) -> None:
        self.own = _MODULE_DICT.__get__(module)

    def __getitem__(self, name):
        if name in self.own:
            return self.own[name]
        target = self.own.get("_sf_target")
        if target is None or not isinstance(name, str):
            raise KeyError(name)
        try:
            return getattr(target, name)
        except AttributeError:
            raise KeyError(name) from None

    def __iter__(self):
        target = self.own.get("_sf_target")
        remote = target._sf_peer.request("public", (target,)) if target is not None else []
        return iter(dict.fromkeys([*self.own, *remote]))

    def __len__(self):
        return sum(1 for _ in self)


def _public(module) -> list[str]:
    names = getattr(module, "__all__", None)
    if names is None:
        names = [n for n in vars(module) if not n.startswith("_")]
    return [str(n) for n in names]


OPS["public"] = _public


# --------------------------------------------------------------------------------------------- values

def _snapshot(probe: Ctx, c) -> object:
    """What a container holds now, to tell after a call whether it changed: a shallow copy when it holds only plain
    values (compared at C speed), else its encoding."""
    t = type(c)
    if t.__name__ == "ndarray" and t.__module__ == "numpy":
        return (c.dtype.str, c.shape, c.tobytes()) if c.dtype.kind != "O" else json.dumps(probe.array(c), default=str)
    if t in (list, set, collections.deque) and (_plain(c) or _plain_tuples(c)):
        return (t, list(c))
    if t is bytearray:
        return bytes(c)
    if isinstance(c, dict) and _plain(list(c.keys())) and _plain(list(c.values())):
        return (t, list(c.items()))
    return json.dumps(probe.contents(c), default=str)


def _mirror_getattr(self, name):
    ref = self.__dict__.get("_sf_ref")
    if ref is None or name.startswith("_"):
        raise AttributeError(name)
    return getattr(ref, name)


def _mirror_str(self):
    text = self.__dict__.get("_sf_str")
    return text if isinstance(text, str) else BaseException.__str__(self)


class Ctx:
    """Encodes the values of one message (and decodes them on the other side).

    Containers get a number in the message ("m"), so aliasing and cycles survive and a reply can name the request's
    own containers ("A"), which the requester then updates in place with what the call changed ("sy")."""

    def __init__(self, peer: Peer, args: list | None = None, home: dict[int, int] | None = None, dry: bool = False):
        self.peer = peer
        self.shared: list = []               # containers numbered in this message
        self.seen: dict[int, int] = {}       # id(container) → its number (encoding)
        self.table: dict[int, object] = {}   # number → container (decoding)
        self.args = args or []               # the request's containers, for "A" in its reply
        self.home = home or {}               # id(container of the request) → its number (encoding a reply)
        self.dry = dry                       # only fingerprinting: don't hand anything over

    # -- encoding
    def enc(self, x):
        t = type(x)
        if x is None or t is bool or t is str:
            return x
        if t is int:
            return x if -BIG < x < BIG else {"i": format(x, "x")}
        if t is float:
            return x if math.isfinite(x) else {"f": repr(x)}
        if t in CONTAINERS:
            n = self.home.get(id(x))
            if n is not None:
                return {"A": n}
            m = self.seen.get(id(x))
            if m is not None:
                return {"M": m}
            m = self.seen[id(x)] = len(self.shared)
            self.shared.append(x)
            out = self.contents(x)
            out["m"] = m
            return out
        if t is tuple:
            return {"t": list(x), "p": 1} if _plain(x) else {"t": [self.enc(v) for v in x]}
        if t is frozenset:
            return {"fs": [self.enc(v) for v in x]}
        if t is bytes:
            return {"b": base64.b64encode(x).decode()}
        if t is complex:
            return {"c": [self.enc(x.real), self.enc(x.imag)]}
        if t in DATES.values():
            return {"dt": x.isoformat(), "y": t.__name__}
        if t is datetime.timedelta:
            return {"td": [x.days, x.seconds, x.microseconds]}
        if t is decimal.Decimal:
            return {"dec": str(x)}
        if t is fractions.Fraction:
            return {"fr": [self.enc(x.numerator), self.enc(x.denominator)]}
        if t is range:
            return {"rg": [x.start, x.stop, x.step]}
        if t is slice:
            return {"sl": [self.enc(x.start), self.enc(x.stop), self.enc(x.step)]}
        if t.__name__ in PATHS and PATHS[t.__name__] is t:
            return {"p": str(x), "y": t.__name__}
        if t in DICT_VIEWS:
            kind = DICT_VIEWS.index(t)
            return {"dv": [self.enc(v) for v in (x if kind < 2 else (w for pair in x for w in pair))], "y": kind}
        if t is types.TracebackType:
            return None
        if t is BoundMethod:
            return {"bm": [self.enc(x._sf_obj), x._sf_name]}
        if isinstance(x, BaseException):
            return self.exception(x)
        if isinstance(x, type):
            return self.cls(x)
        if t.__module__.startswith(("numpy", "pandas")):
            out = self.data(x, t)
            if out is not None:
                return out
        if t is types.ModuleType and self.peer.side == "l":
            return {"md": str(x.__name__), "r": self.ref(x)["o"] if not self.dry else -id(x)}
        return self.ref(x)

    # -- numpy and pandas values: copied as their raw data (never pickled), so checks use them like their own
    def data(self, x, t):
        """The encoding of a numpy / pandas value, or None (a kind not copied here: it goes as a proxy)."""
        np, pd = sys.modules.get("numpy"), sys.modules.get("pandas")
        mark = len(self.shared)
        try:
            if np is not None:
                if t is np.ndarray:
                    n = self.home.get(id(x))
                    if n is not None:
                        return {"A": n}
                    m = self.seen.get(id(x))
                    if m is not None:
                        return {"M": m}
                    out = self.array(x)
                    m = self.seen[id(x)] = len(self.shared)
                    self.shared.append(x)
                    out["m"] = m
                    return out
                if isinstance(x, np.generic) and t.__module__ == "numpy":
                    spec = self.array(np.asarray(x))["nd"]
                    return {"ng": spec} if "b" in spec else None
                if t is np.ma.MaskedArray:
                    return {"ma": [self.array(np.asarray(x.data)), self.array(np.ma.getmaskarray(x))]}
            if pd is not None and np is not None:
                if t is pd.DataFrame:
                    return {"pf": {"c": self.enc(x.columns), "i": self.enc(x.index),
                                   "v": [self.values(x.iloc[:, j]) for j in range(x.shape[1])]}}
                if t is pd.Series:
                    return {"ps": {"v": self.values(x), "i": self.enc(x.index), "n": self.enc(x.name)}}
                if t is pd.RangeIndex:
                    return {"ri": [int(x.start), int(x.stop), int(x.step)], "n": self.enc(x.name)}
                if t is pd.MultiIndex:
                    return {"mi": {"lv": [self.enc(lv) for lv in x.levels],
                                   "co": [self.array(np.asarray(c)) for c in x.codes], "n": [self.enc(n) for n in x.names]}}
                if isinstance(x, pd.Index) and t.__module__.startswith("pandas"):
                    out = {"pi": {"v": self.values(x), "n": self.enc(x.name)}}
                    freq = getattr(x, "freqstr", None)
                    if isinstance(freq, str):
                        out["pi"]["f"] = freq
                    return out
                if x is pd.NaT:
                    return {"nat": 1}
                if x is pd.NA:
                    return {"na": 1}
                if t is pd.Timestamp:
                    if x.tz is None:
                        return {"ts": [x.isoformat(), None]}
                    return {"ts": [x.tz_convert("UTC").tz_localize(None).isoformat(), str(x.tz)]}
                if t is pd.Timedelta:
                    return {"tdl": int(x.value)}
        except Exception:  # noqa: BLE001 - a kind (or a dtype) not copied here: the whole value goes as a proxy
            for obj in self.shared[mark:]:
                self.seen.pop(id(obj), None)
            del self.shared[mark:]
            return None
        return None

    def array(self, x) -> dict:
        kind = x.dtype.kind
        if kind == "O":
            return {"nd": {"o": [self.enc(v) for v in x.ravel()], "sh": list(x.shape)}}
        dt = x.dtype.str
        if not DTYPE.match(dt):
            raise _NotCopied
        import numpy as np

        return {"nd": {"dt": dt, "sh": list(x.shape), "b": base64.b64encode(np.ascontiguousarray(x).tobytes()).decode()}}

    def values(self, x) -> dict:
        """The values of a pandas Series or Index, keeping their dtype."""
        import numpy as np
        import pandas as pd

        dtype = x.dtype
        if isinstance(dtype, np.dtype):
            return self.array(np.asarray(x.to_numpy()))
        if isinstance(dtype, pd.CategoricalDtype):
            cat = pd.Categorical(x)
            return {"cat": [self.array(np.asarray(cat.codes)), self.enc(pd.Index(cat.categories)), bool(cat.ordered)]}
        if isinstance(dtype, pd.DatetimeTZDtype):
            utc = pd.DatetimeIndex(x).tz_convert("UTC").tz_localize(None)
            return {"tz": [self.array(np.asarray(utc.to_numpy())), str(dtype.tz)]}
        name = str(dtype)
        if name not in EXTENSION_DTYPES:
            raise _NotCopied
        return {"ext": [name, [self.enc(None if v is pd.NA or (isinstance(v, float) and v != v) else v)
                               for v in list(x)]]}

    def contents(self, x) -> dict:
        t = type(x)
        if t is list or t is set:
            tag = "l" if t is list else "s"
            if _plain(x):
                return {tag: list(x), "p": 1}
            if _plain_tuples(x):                         # JSON writes each tuple as an array; "pt" makes them tuples again
                return {tag: list(x), "pt": 1}
            return {tag: [self.enc(v) for v in x]}
        if t is bytearray:
            return {"ba": base64.b64encode(bytes(x)).decode()}
        if t is collections.deque:
            return {"q": [self.enc(v) for v in x], "ml": x.maxlen}
        keys, values = list(x.keys()), list(x.values())
        if _plain(keys) and _plain(values):
            out: dict = {"d": [keys, values], "p": 1}
        else:
            out = {"d": [[self.enc(k), self.enc(v)] for k, v in zip(keys, values)]}
        if t is not dict:
            out["y"] = t.__name__
            if t is collections.defaultdict:
                out["df"] = self.enc(x.default_factory)
        return out

    def ref(self, x, kind: str | None = None) -> dict:
        peer = self.peer
        home = peer.home_id(x)
        if home is not None:
            return {"h": home}
        if self.dry:
            return {"o": -id(x)}
        if peer.guard:
            peer.check_export(x)
        if kind is None:
            kind = "f" if isinstance(x, (types.FunctionType, types.BuiltinFunctionType, types.MethodType)) else "x"
        out = {"o": peer.export(x), "k": kind}
        if kind == "x" and peer.side == "l" and not isinstance(x, type):
            token, names = peer.method_table(type(x))
            out["mt"] = token
            if names is not None:
                out["mn"] = names
        return out

    def cls(self, c: type) -> dict:
        home = self.peer.home_id(c)
        if home is not None:
            return {"h": home}
        path = self.peer.class_path(c)
        out: dict = {"n": str(c.__name__), "q": str(getattr(c, "__qualname__", c.__name__)), "m": str(c.__module__)}
        if path:
            out["p"] = path
        if not path or (c.__module__ != "builtins" and self.peer.side == "l"):
            out["r"] = self.ref(c, "c")["o"] if not self.dry else -id(c)     # in case the other side can't load it
            if issubclass(c, BaseException):
                out["b"] = [self.cls(b) for b in c.__bases__]
        return {"K": out}

    def exception(self, e: BaseException, tb: bool = False, depth: int = 0) -> dict:
        home = self.peer.home_id(e)
        if home is not None:
            return {"h": home}
        try:
            args = [self.enc(a) for a in e.args]
        except Exception:  # noqa: BLE001 - something we can't hand over
            args = [str(e)]
        out: dict = {"c": self.cls(type(e)), "a": args}
        try:
            out["s"] = str(e)
        except Exception:  # noqa: BLE001
            pass
        attrs = {}
        for key, value in list(getattr(e, "__dict__", {}).items()):
            if isinstance(key, str) and not key.startswith("_"):
                try:
                    attrs[key] = self.enc(value)
                except Exception:  # noqa: BLE001
                    pass
        if attrs:
            out["d"] = attrs
        cause = e.__cause__
        if isinstance(cause, BaseException) and depth < 3:     # `raise X from Y`: the test may check Y
            out["cause"] = self.exception(cause, depth=depth + 1)
        if not self.dry and not self.peer.guard:
            out["r"] = self.peer.export(e)
        if tb and self.peer.show_traceback:
            out["tb"] = self.peer.show_traceback(e)
        return {"E": out}

    # -- decoding
    def dec(self, v):
        t = type(v)
        if v is None or t is bool or t is str or t is int or t is float:
            return v
        if t is not dict or not v:
            raise ProtocolError(f"unexpected value {v!r:.80}")
        tag = next(iter(v))
        if tag in ("l", "d", "s", "ba", "q"):
            m = v.get("m")
            obj = self._empty(tag, v)
            if m is not None:
                self.table[int(m)] = obj
            self._fill(obj, tag, v)
            return obj
        if tag == "M":
            return self.table[int(v["M"])]
        if tag == "A":
            return self.args[int(v["A"])]
        if tag == "t":
            return tuple(_checked(v["t"]) if v.get("p") else (self.dec(x) for x in v["t"]))
        if tag == "fs":
            return frozenset(self.dec(x) for x in v["fs"])
        if tag == "o":
            methods = None
            token = v.get("mt")
            if token is not None and self.peer.side == "t":
                if isinstance(v.get("mn"), list):
                    self.peer._method_names[int(token)] = frozenset(str(n) for n in v["mn"])
                methods = self.peer._method_names.get(int(token))
            return self.peer.proxy(int(v["o"]), str(v.get("k", "x")), methods)
        if tag == "bm" and self.peer.side == "l":
            return getattr(self.dec(v["bm"][0]), str(v["bm"][1]))
        if tag == "h":
            return self.peer.local(int(v["h"]))
        if tag == "i":
            return int(str(v["i"]), 16)
        if tag == "f":
            text = str(v["f"])
            if text not in ("nan", "inf", "-inf"):
                raise ProtocolError("bad float")
            return float(text)
        if tag == "b":
            return base64.b64decode(str(v["b"]))
        if tag == "c":
            return complex(float(self.dec(v["c"][0])), float(self.dec(v["c"][1])))
        if tag == "dt":
            return DATES[str(v["y"])].fromisoformat(str(v["dt"]))
        if tag == "td":
            return datetime.timedelta(*(int(x) for x in v["td"]))
        if tag == "dec":
            return decimal.Decimal(str(v["dec"]))
        if tag == "fr":
            return fractions.Fraction(int(self.dec(v["fr"][0])), int(self.dec(v["fr"][1])))
        if tag == "rg":
            return range(*(int(x) for x in v["rg"]))
        if tag == "sl":
            return slice(*(self.dec(x) for x in v["sl"]))
        if tag == "p":
            return PATHS[str(v["y"])](str(v["p"]))
        if tag == "dv":
            items = [self.dec(x) for x in v["dv"]]
            kind = int(v["y"])
            if kind == 0:
                return dict.fromkeys(items).keys()
            if kind == 1:
                return dict(enumerate(items)).values()
            return dict(zip(items[0::2], items[1::2])).items()
        if tag == "nd":
            obj = self.unarray(v["nd"])
            m = v.get("m")
            if m is not None:
                self.table[int(m)] = obj
            return obj
        if tag in DATA_TAGS:
            return self.undata(tag, v)
        if tag == "md":
            module = self.peer.own_module(str(v["md"]))
            return module if module is not None else self.peer.proxy(int(v["r"]), "x")
        if tag == "K":
            return self.peer.decode_class(self, v["K"])
        if tag == "E":
            return self.peer.decode_exception(self, v["E"])
        raise ProtocolError(f"unknown tag {tag!r:.40}")

    def unarray(self, spec):
        np = importlib.import_module("numpy")
        if not isinstance(spec, dict):
            raise ProtocolError("bad array")
        shape = _shape(spec)
        if "o" in spec:
            items = [self.dec(x) for x in spec["o"]]
            arr = np.empty(len(items), dtype=object)
            for i, item in enumerate(items):
                arr[i] = item
        else:
            dt = spec.get("dt")
            if not isinstance(dt, str) or not DTYPE.match(dt):
                raise ProtocolError("bad dtype")
            arr = np.frombuffer(base64.b64decode(str(spec["b"])), dtype=np.dtype(dt)).copy()
        if arr.size != math.prod(shape):
            raise ProtocolError("bad array size")
        return arr.reshape(shape)

    def unvalues(self, v):
        """The values of a Series / Index (see Ctx.values): a numpy array or a pandas array."""
        pd = importlib.import_module("pandas")
        if not isinstance(v, dict) or len(v) != 1:
            raise ProtocolError("bad values")
        tag, spec = next(iter(v.items()))
        if tag == "nd":
            return self.unarray(spec)
        if tag == "cat":
            codes, cats, ordered = spec
            return pd.Categorical.from_codes(self.unarray(codes["nd"]), categories=self.dec(cats), ordered=bool(ordered))
        if tag == "tz":
            utc = pd.DatetimeIndex(self.unarray(spec[0]["nd"])).tz_localize("UTC").tz_convert(str(spec[1]))
            return utc.array
        if tag == "ext" and spec[0] in EXTENSION_DTYPES:
            items = [self.dec(x) for x in spec[1]]
            return pd.array([pd.NA if x is None else x for x in items], dtype=str(spec[0]))
        raise ProtocolError("bad values")

    def undata(self, tag: str, v: dict):
        np = importlib.import_module("numpy")
        spec = v[tag]
        if tag == "ng":
            return self.unarray({**spec, "sh": []})[()]
        if tag == "ma":
            return np.ma.MaskedArray(self.unarray(spec[0]["nd"]), mask=self.unarray(spec[1]["nd"]))
        pd = importlib.import_module("pandas")
        if tag == "nat":
            return pd.NaT
        if tag == "na":
            return pd.NA
        if tag == "ts":
            stamp = pd.Timestamp(str(spec[0]))
            return stamp if spec[1] is None else stamp.tz_localize("UTC").tz_convert(str(spec[1]))
        if tag == "tdl":
            return pd.Timedelta(int(spec), unit="ns")
        if tag == "ri":
            return pd.RangeIndex(*(int(n) for n in spec), name=self.dec(v.get("n")))
        if tag == "mi":
            return pd.MultiIndex(levels=[self.dec(lv) for lv in spec["lv"]],
                                 codes=[self.unarray(c["nd"]) for c in spec["co"]], names=[self.dec(n) for n in spec["n"]])
        if tag == "pi":
            index = pd.Index(self.unvalues(spec["v"]), name=self.dec(spec.get("n")))
            freq = spec.get("f")
            if isinstance(freq, str) and isinstance(index, (pd.DatetimeIndex, pd.TimedeltaIndex)):
                try:
                    index = type(index)(index, freq=freq)
                except (ValueError, TypeError):
                    pass
            return index
        if tag == "ps":
            return pd.Series(self.unvalues(spec["v"]), index=self.dec(spec["i"]), name=self.dec(spec.get("n")))
        if tag == "pf":
            index = self.dec(spec["i"])
            columns = [self.unvalues(c) for c in spec["v"]]
            frame = pd.DataFrame({j: c for j, c in enumerate(columns)}, index=index) if columns else pd.DataFrame(index=index)
            frame.columns = self.dec(spec["c"])
            return frame
        raise ProtocolError(f"unknown tag {tag!r:.40}")

    def _empty(self, tag: str, v: dict):
        if tag == "l":
            return []
        if tag == "s":
            return set()
        if tag == "ba":
            return bytearray()
        if tag == "q":
            ml = v.get("ml")
            return collections.deque(maxlen=None if ml is None else int(ml))
        kind = v.get("y")
        if kind is None:
            return {}
        if kind == "defaultdict":
            factory = self.dec(v.get("df"))
            if factory is not None and not callable(factory):
                raise ProtocolError("bad defaultdict")
            return collections.defaultdict(factory)
        return VALUE_TYPES[str(kind)]()

    def _fill(self, obj, tag: str, v: dict) -> None:
        if v.get("p"):
            if tag == "d":
                keys, values = v["d"]
                dict.update(obj, zip(_checked(keys), _checked(values)))     # (Counter.update would count)
            else:
                (obj.update if tag == "s" else obj.extend)(_checked(v[tag]))
            return
        if v.get("pt") and tag in ("l", "s"):
            (obj.update if tag == "s" else obj.extend)(_checked_tuples(v[tag]))
            return
        if tag == "l":
            obj.extend(self.dec(x) for x in v["l"])
        elif tag == "s":
            for x in v["s"]:
                obj.add(self.dec(x))
        elif tag == "ba":
            obj.extend(base64.b64decode(str(v["ba"])))
        elif tag == "q":
            obj.extend(self.dec(x) for x in v["q"])
        else:
            for pair in v["d"]:
                key, value = pair
                dict.__setitem__(obj, self.dec(key), self.dec(value))

    # -- the in-place updates of a call's argument containers
    def fingerprints(self) -> dict[int, object]:
        if not self.table:
            return {}
        probe = Ctx(self.peer, home={id(c): n for n, c in self.table.items()}, dry=True)
        return {n: _snapshot(probe, c) for n, c in self.table.items()}

    def changes(self, table: dict[int, object], before: dict[int, object]) -> dict[str, dict]:
        probe = Ctx(self.peer, home={id(c): n for n, c in table.items()}, dry=True)
        out = {}
        for n, c in table.items():
            try:
                if _snapshot(probe, c) != before.get(n):
                    out[str(n)] = self.contents(c) if isinstance(c, CONTAINERS) else self.array(c)
            except Exception:  # noqa: BLE001 - changed into something we can't hand over: leave it
                pass
        return out

    def apply(self, changes: dict | None) -> None:
        if not changes:
            return
        fresh = {}
        for key, v in changes.items():
            n = int(key)
            if not isinstance(v, dict) or not v:
                raise ProtocolError("bad update")
            tag = next(iter(v))
            if tag == "nd":
                fresh[n] = self.unarray(v["nd"])
                continue
            obj = self._empty(tag, v)
            self._fill(obj, tag, v)
            fresh[n] = obj
        for n, new in fresh.items():
            old = self.args[n]
            if type(new).__name__ == "ndarray":
                if type(old) is type(new) and old.shape == new.shape and old.flags.writeable:
                    old[...] = new
                continue
            if type(old) is not type(new) and not (isinstance(old, dict) and isinstance(new, dict)):
                continue
            if isinstance(old, dict):
                old.clear()
                dict.update(old, new)
            elif isinstance(old, (set, collections.deque)):
                old.clear()
                (old.update if isinstance(old, set) else old.extend)(new)
            else:
                old[:] = new


class _NotCopied(Exception):
    """A numpy / pandas value of a kind that isn't copied (it goes as a proxy instead)."""


# numpy dtypes copied as raw bytes: booleans, numbers, dates, durations, fixed-width text
DTYPE = re.compile(r"[<>|=]?(?:b1|[iu][1248]|f[248]|c(?:8|16)|[mM]8(?:\[[0-9]*[a-zA-Z]+\])?|[US][0-9]{1,6})\Z")
# pandas' own nullable dtypes, rebuilt with pd.array(values, dtype=name)
EXTENSION_DTYPES = {"Int8", "Int16", "Int32", "Int64", "UInt8", "UInt16", "UInt32", "UInt64", "Float32", "Float64",
                    "boolean", "string", "str"}
MAX_DIMS = 32
# modules a check may use as its own when the learner's code has them (no state shared with the learner's code)
OWN_MODULES = {"numpy", "pandas", "math", "cmath", "statistics", "decimal", "fractions", "re", "json", "datetime",
               "collections", "itertools", "functools", "operator", "string", "textwrap", "numbers", "heapq", "bisect",
               "copy", "dataclasses", "enum", "typing", "io"}
# installed libraries whose classes a notebook check may use as its own (`isinstance(t, matplotlib.text.Annotation)`)
LIBRARIES = OWN_MODULES | {"matplotlib", "seaborn", "scipy"}
DATA_TAGS = {"ng", "ma", "nat", "na", "ts", "tdl", "ri", "mi", "pi", "ps", "pf"}


def _shape(spec) -> tuple[int, ...]:
    shape = spec.get("sh")
    if type(shape) is not list or len(shape) > MAX_DIMS or not all(type(n) is int and 0 <= n < BIG for n in shape):
        raise ProtocolError("bad shape")
    return tuple(shape)


def _checked(values: list) -> list:
    if type(values) is not list or not set(map(type, values)) <= SCALARS:
        raise ProtocolError("bad plain values")
    return values


# --------------------------------------------------------------------------------------------- the connection

class Peer:
    """One end of the connection. Each thread that makes requests has a channel; the other side serves a channel with
    a thread of its own, so nested callbacks, thread identity and concurrency all carry over."""

    def __init__(self, sock: socket.socket, side: str, *, guard: bool = False, deadline: float | None = None) -> None:
        self.sock = sock
        self.side = side                       # "t": the checker, "l": the learner's code
        self.guard = guard                     # limit what the other side may do with this side's objects
        self.deadline = deadline               # time.monotonic() past which the other side is given up on
        self.gone: str | None = None
        self.show_traceback = None             # learner side: the traceback text of an exception, for the test report
        self.before_send = None                # extra fields for every message (output, environment, cwd)
        self.on_receive = None                 # runs in the reader thread for every message, in order
        self.on_handle = None                  # runs in the thread that takes a message
        self.trusted_class = None              # learner side: is a class the platform's (not the learner's)?
        self.library_classes = False           # checker side: use its own copy of an installed library's classes
        self._send_lock = threading.Lock()
        self._lock = threading.Lock()
        self._queues: dict[str, queue.SimpleQueue] = {}
        self._workers: set[str] = {"t0"} if side == "l" else set()
        self._exports: dict[int, list] = {}    # export id → [object, times sent]
        self._export_ids: dict[int, int] = {}  # id(object) → export id
        self._next_export = itertools.count(1)
        self._proxies: weakref.WeakValueDictionary[int, Proxy] = weakref.WeakValueDictionary()
        self._mirrors: dict[int, type] = {}    # remote class id → stand-in exception class
        self._mirror_ids: dict[int, int] = {}  # id(stand-in class) → remote class id
        self._method_tables: dict[int, tuple] = {}  # learner side: id(class) → (class, number)
        self._method_names: dict[int, frozenset] = {}  # checker side: number → method names
        self._released: list = []
        self._ids = itertools.count(1)
        self._channels = itertools.count(1)
        self._local = threading.local()
        self._read_lock = threading.Lock()
        self._inflight = 0                     # threads waiting for a message
        self._active = 0.0                     # when one last stopped waiting

    # -- objects
    def export(self, obj) -> int:
        with self._lock:
            eid = self._export_ids.get(id(obj))
            if eid is None:
                eid = next(self._next_export)
                self._export_ids[id(obj)] = eid
                self._exports[eid] = [obj, 0]
            self._exports[eid][1] += 1
            return eid

    def local(self, eid: int):
        try:
            return self._exports[eid][0]
        except KeyError:
            raise ProtocolError(f"unknown object {eid}") from None

    def home_id(self, obj) -> int | None:
        """If `obj` stands for an object of the other side, that object's id there."""
        t = type(obj)
        if t is Proxy or t is ProxyFunction or t is ProxyClass:
            if object.__getattribute__(obj, "_sf_peer") is self:
                return object.__getattribute__(obj, "_sf_rid")
            return None
        if t is RemoteModule:
            target = _MODULE_DICT.__get__(obj).get("_sf_target")
            return None if target is None else self.home_id(target)
        if isinstance(obj, type):
            return self._mirror_ids.get(id(obj))
        if isinstance(obj, BaseException):
            ref = getattr(obj, "__dict__", {}).get("_sf_ref")
            return None if ref is None else self.home_id(ref)
        return None

    def proxy(self, rid: int, kind: str, methods: frozenset | None = None) -> Proxy:
        with self._lock:
            p = self._proxies.get(rid)
            if p is not None:
                object.__setattr__(p, "_sf_n", object.__getattribute__(p, "_sf_n") + 1)
                if methods is not None:
                    object.__setattr__(p, "_sf_methods", methods)
                return p
            cls = ProxyFunction if kind == "f" else ProxyClass if kind == "c" else Proxy
            p = object.__new__(cls)
            object.__setattr__(p, "_sf_peer", self)
            object.__setattr__(p, "_sf_rid", rid)
            object.__setattr__(p, "_sf_n", 1)
            object.__setattr__(p, "_sf_methods", methods)
            self._proxies[rid] = p
            return p

    def method_table(self, cls: type) -> tuple[int, list[str] | None]:
        """Learner side: a number for `cls` and, the first time, the names of the methods it defines (plain functions)."""
        with self._lock:
            entry = self._method_tables.get(id(cls))
            if entry is not None and entry[0] is cls:
                return entry[1], None
        names, seen = [], set()
        try:
            for klass in type.__getattribute__(cls, "__mro__"):
                if klass is object:
                    break
                for key, value in list(type.__getattribute__(klass, "__dict__").items()):
                    if key not in seen:
                        seen.add(key)
                        if type(value) is types.FunctionType and not key.startswith("__"):
                            names.append(key)
        except Exception:  # noqa: BLE001 - an unusual class: no shortcut
            names = []
        with self._lock:
            token = len(self._method_tables) + 1
            self._method_tables[id(cls)] = (cls, token)
        return token, names

    def _release(self, rid, count) -> None:
        with self._lock:
            entry = self._exports.get(int(rid))
            if entry is None:
                return
            entry[1] -= int(count)
            if entry[1] <= 0:
                del self._exports[int(rid)]
                self._export_ids.pop(id(entry[0]), None)

    def check_export(self, x) -> None:
        """Checker side: refuse to hand learner code anything that reaches the rest of this process."""
        if isinstance(x, UNSAFE_TYPES) and type(x) is not RemoteModule:
            raise TypeError(f"a {type(x).__name__} can't be passed to the code under test")
        if isinstance(x, (types.FunctionType, types.BuiltinFunctionType, types.MethodType, types.BuiltinMethodType)):
            module = getattr(x, "__module__", None) or ""
            owner = getattr(x, "__self__", None)
            if isinstance(owner, types.ModuleType):
                module = owner.__name__
            if module.partition(".")[0] in DENY_MODULES and not (module == "builtins" and x.__name__ in SAFE_BUILTINS):
                raise TypeError(f"{module}.{getattr(x, '__name__', '?')} can't be passed to the code under test")

    def class_path(self, c: type) -> str | None:
        """'module:qualname' when the other side can (and may) use this class by name, rather than through a proxy."""
        module = getattr(c, "__module__", None)
        qual = getattr(c, "__qualname__", None)
        if not isinstance(module, str) or not isinstance(qual, str) or "<" in qual:
            return None
        if self.side == "l":                   # builtins, installed libraries: the checker may use its own class
            if self.trusted_class is None:
                if not (module == "builtins" or issubclass(c, BaseException)):
                    return None
            elif not self.trusted_class(c):
                return None
        elif module != "builtins" and not _installed(getattr(sys.modules.get(module), "__file__", None) or ""):
            return None
        if _resolve(module, qual, importing=False) is not c:
            return None
        return f"{module}:{qual}"

    def own_module(self, name: str):
        """Checker side: this process's own copy of a module the learner's code uses (`np`, `pd`…), for modules
        without state of their own; None: use the learner's, through a proxy (matplotlib's figures are there)."""
        if self.side != "t" or not name.replace(".", "").replace("_", "").isalnum():
            return None
        top = name.partition(".")[0]
        if top not in OWN_MODULES or name.startswith(("numpy.random", "pandas.io")) or name in LEARNER_MODULES:
            return None
        try:
            module = importlib.import_module(name)
        except Exception:  # noqa: BLE001
            return None
        path = getattr(module, "__file__", None)
        return module if (not path and name in sys.builtin_module_names) or _installed(path or "") else None

    def decode_class(self, ctx: Ctx, spec: dict):
        if not isinstance(spec, dict):
            raise ProtocolError("bad class")
        path = spec.get("p")
        if isinstance(path, str):
            module, _, qual = path.partition(":")
            library = self.side == "t" and self.library_classes and module.partition(".")[0] in LIBRARIES \
                and module.partition(".")[0] not in LEARNER_MODULES
            c = _resolve(module, qual, importing=self.side == "l" or library)
            if isinstance(c, type) and (self.side == "l" or module == "builtins" or issubclass(c, BaseException) or (
                    library and _installed(getattr(sys.modules.get(module), "__file__", None) or ""))):
                return c
        rid = spec.get("r")
        if not isinstance(rid, int):
            raise ProtocolError(f"unknown class {path!r:.80}")
        bases = spec.get("b")
        if bases is None:
            return self.proxy(rid, "c")
        with self._lock:
            mirror = self._mirrors.get(rid)
        if mirror is not None:
            return mirror
        decoded = tuple(b for b in (ctx.dec(b) for b in bases) if isinstance(b, type) and issubclass(b, BaseException))
        name, qual = str(spec.get("n", "Error")), str(spec.get("q", spec.get("n", "Error")))
        namespace = {"__module__": str(spec.get("m", "solution")), "__qualname__": qual,
                     "__getattr__": _mirror_getattr, "__str__": _mirror_str}
        try:
            mirror = type(name, decoded or (Exception,), namespace)
        except TypeError:                      # bases that can't be combined here
            mirror = type(name, (decoded[0] if decoded else Exception,), namespace)
        ref = self.proxy(rid, "c")
        with self._lock:
            mirror = self._mirrors.setdefault(rid, mirror)
            self._mirror_ids[id(mirror)] = rid
            mirror._sf_class = ref             # keeps the remote class alive for as long as this stand-in
        return mirror

    def decode_exception(self, ctx: Ctx, spec: dict) -> BaseException:
        if not isinstance(spec, dict):
            raise ProtocolError("bad exception")
        cls = ctx.dec(spec.get("c"))
        if not (isinstance(cls, type) and issubclass(cls, BaseException)):
            cls = Exception
        if self.side == "t" and (issubclass(cls, (KeyboardInterrupt, GeneratorExit))
                                 or str(cls.__module__).partition(".")[0] in RUNNER_EXCEPTIONS):
            cls = RuntimeError                 # must not stop, skip or xfail the tests themselves
        args = tuple(ctx.dec(a) for a in spec.get("a", ()))
        try:
            exc = cls(*args)
        except Exception:  # noqa: BLE001 - a constructor with other arguments
            exc = cls.__new__(cls)
            exc.args = args
        for key, value in (spec.get("d") or {}).items():
            try:
                setattr(exc, str(key), ctx.dec(value))
            except Exception:  # noqa: BLE001
                pass
        if spec.get("cause") is not None:
            cause = ctx.dec(spec["cause"])
            if isinstance(cause, BaseException):
                exc.__cause__ = cause
        if isinstance(spec.get("s"), str) and self._mirror_ids.get(id(cls)) is not None:
            exc.__dict__["_sf_str"] = spec["s"]
        if isinstance(spec.get("r"), int):
            exc.__dict__["_sf_ref"] = self.proxy(spec["r"], "x")
        if isinstance(spec.get("tb"), str) and spec["tb"].strip():
            try:
                exc.add_note(spec["tb"].rstrip())
            except Exception:  # noqa: BLE001
                pass
        return exc

    # -- messages
    def channel(self) -> str:
        ch = getattr(self._local, "ch", None)
        if ch is None:
            n = 0 if threading.current_thread() is threading.main_thread() else next(self._channels)
            ch = self._local.ch = f"{self.side}{n}"
        return ch

    def _queue(self, ch: str) -> queue.SimpleQueue:
        with self._lock:
            q = self._queues.get(ch)
            if q is None:
                q = self._queues[ch] = queue.SimpleQueue()
            return q

    def send(self, msg: dict) -> None:
        with self._send_lock:
            if self._released:
                n = len(self._released)
                msg["rel"] = self._released[:n]
                del self._released[:n]
            if self.before_send is not None:
                extra = self.before_send()
                if extra:
                    msg.update(extra)
            data = json.dumps(msg, separators=(",", ":"), default=_unencodable).encode()
            if len(data) > MAX_MESSAGE:
                raise ValueError("the value is too large to pass between the tests and your code")
            try:
                self.sock.sendall(struct.pack(">I", len(data)) + data)
            except OSError:
                self.stop(EXITED)
                raise LearnerStopped(self.gone or EXITED) from None

    def request(self, op: str, args: tuple, kwargs: dict | None = None):
        if self.gone:
            raise LearnerStopped(self.gone)
        ch = self.channel()
        mid = next(self._ids)
        ctx = Ctx(self)
        msg: dict = {"k": "q", "ch": ch, "id": mid, "op": op, "a": [ctx.enc(a) for a in args]}
        if kwargs:
            msg["kw"] = {str(k): ctx.enc(v) for k, v in kwargs.items()}
        self.send(msg)
        reply = self._wait(ch, mid)
        rctx = Ctx(self, args=ctx.shared)
        rctx.apply(reply.get("sy"))
        if reply.get("k") == "e":
            raise rctx.dec(reply.get("e"))
        return rctx.dec(reply.get("v"))

    def _wait(self, ch: str, mid: int) -> dict:
        while True:
            msg = self._next(ch)
            if msg is None or msg is _IDLE:
                raise LearnerStopped(self.gone or EXITED)
            if msg.get("k") == "q":
                self.serve_one(ch, msg)
            elif msg.get("id") == mid:
                return msg

    def serve_one(self, ch: str, msg: dict) -> None:
        ctx = Ctx(self)
        reply: dict = {"k": "r", "ch": ch, "id": msg.get("id")}
        before: dict[int, str] | None = None
        try:
            op = msg.get("op")
            fn = OPS.get(op) if isinstance(op, str) else None
            if op == "import" and self.side == "l":
                fn = _import
            if fn is None or (self.guard and op not in CALLBACK_OPS):
                raise PermissionError(f"operation {op!r:.40} is not available")
            args = [ctx.dec(a) for a in msg.get("a") or ()]
            kwargs = {str(k): ctx.dec(v) for k, v in (msg.get("kw") or {}).items()}
            if self.guard:
                self._check_use(op, args)
            before = ctx.fingerprints()
            result = fn(*args, **kwargs)
            rctx = Ctx(self, home={id(c): n for n, c in ctx.table.items()})
            reply["v"] = rctx.enc(result)
        except BaseException as exc:  # noqa: BLE001 - the code's own error, reported to the other side
            rctx = Ctx(self, home={id(c): n for n, c in ctx.table.items()})
            reply = {"k": "e", "ch": ch, "id": msg.get("id")}
            try:
                reply["e"] = rctx.exception(exc, tb=True)
            except Exception:  # noqa: BLE001
                reply["e"] = Ctx(self).exception(RuntimeError(f"{type(exc).__name__}: {exc}"))
        if ctx.table and before is not None:
            changes = rctx.changes(ctx.table, before)
            if changes:
                reply["sy"] = changes
        try:
            self.send(reply)
        except (TypeError, ValueError) as exc:
            self.send({"k": "e", "ch": ch, "id": msg.get("id"), "e": Ctx(self).exception(RuntimeError(str(exc)))})

    def _check_use(self, op: str, args: list) -> None:
        if op in ("getattr", "setattr", "delattr"):
            name = args[1] if len(args) > 1 else None
            if not isinstance(name, str) or (name.startswith("_") and name not in PUBLIC_DUNDERS):
                raise AttributeError(f"attribute {name!r:.40} of the test's objects is not available to your code")

    # -- reading: whichever thread is waiting reads the socket itself (no hand-over between threads on the way), and
    # passes on what it reads for other threads; a background thread reads only while no thread is waiting
    def _next(self, ch: str, idle: float | None = None):
        """The next message for channel `ch` (None: the connection ended; _IDLE: nothing for `idle` seconds)."""
        q = self._queue(ch)
        until = None if idle is None else time.monotonic() + idle
        with self._lock:
            self._inflight += 1
        try:
            while True:
                if not q.empty():
                    msg = q.get()
                    return self._took(msg)
                if self.gone:
                    return None
                now = time.monotonic()
                if self.deadline is not None and now >= self.deadline:
                    self.stop(TIMEOUT)
                    return None
                if until is not None and now >= until:
                    return _IDLE
                ends = [t for t in (self.deadline, until) if t is not None]
                wait = min(ends) - now if ends else None
                if self._read_lock.acquire(blocking=False):
                    try:
                        msg = q.get() if not q.empty() else self._read_for(ch, wait)
                    finally:
                        self._read_lock.release()
                    if msg is _NOTHING:
                        continue
                    return self._took(msg)
                try:
                    msg = q.get(timeout=0.002 if wait is None else max(0.0, min(0.002, wait)))
                except queue.Empty:
                    continue
                return self._took(msg)
        finally:
            with self._lock:
                self._inflight -= 1
                self._active = time.monotonic()

    def _took(self, msg):
        if msg is not None and self.on_handle is not None:
            self.on_handle(msg)
        return msg

    def _read_for(self, ch: str, wait: float | None):
        """Read (holding the read lock) until a message for `ch` arrives; others go to their threads' queues."""
        until = None if wait is None else time.monotonic() + wait
        while True:
            left = None if until is None else until - time.monotonic()
            if left is not None and left <= 0:
                return _NOTHING
            try:
                ready, _, _ = select.select([self.sock], [], [], left)
            except (OSError, ValueError):
                self.stop(EXITED)
                return None
            if not ready:
                return _NOTHING
            msg = self._read_message()
            if msg is None:
                return None
            if msg["ch"] == ch:
                return msg
            self._deliver(msg["ch"], msg)

    def _read_message(self) -> dict | None:
        try:
            head = self._recv(4)
            if head is None:
                self.stop(EXITED)
                return None
            (size,) = struct.unpack(">I", head)
            if size > MAX_MESSAGE:
                raise ProtocolError("message too large")
            data = self._recv(size)
            if data is None:
                self.stop(EXITED)
                return None
            msg = json.loads(data)
            if not isinstance(msg, dict) or not isinstance(msg.get("ch"), str):
                raise ProtocolError("bad message")
            for item in msg.pop("rel", None) or ():
                self._release(*item)
            if self.on_receive is not None:
                self.on_receive(msg)
            return msg
        except (ProtocolError, ValueError, TypeError) as exc:
            self.stop(f"it sent something the tests could not read: {exc}"[:200])
        except OSError:
            self.stop(EXITED)
        return None

    def run_reader(self) -> None:
        """Background reader: messages nobody is waiting for (a new thread of the other side, a callback while this
        side's threads are all busy running code)."""
        while not self.gone:
            with self._lock:
                busy = self._inflight > 0 or time.monotonic() - self._active < 0.002
            if busy or not self._read_lock.acquire(timeout=0.01):
                time.sleep(0.002)
                continue
            try:
                try:
                    ready, _, _ = select.select([self.sock], [], [], 0.05)
                except (OSError, ValueError):
                    self.stop(EXITED)
                    return
                msg = self._read_message() if ready else _NOTHING
                if msg is None:
                    return
                if msg is not _NOTHING:
                    self._deliver(msg["ch"], msg)
            finally:
                self._read_lock.release()

    def _recv(self, n: int) -> bytes | None:
        chunks, got = [], 0
        while got < n:
            chunk = self.sock.recv(min(n - got, 1 << 20))
            if not chunk:
                return None
            chunks.append(chunk)
            got += len(chunk)
        return b"".join(chunks)

    def _deliver(self, ch: str, msg: dict) -> None:
        start = False
        with self._lock:
            q = self._queues.get(ch)
            if q is None:
                q = self._queues[ch] = queue.SimpleQueue()
            if not ch.startswith(self.side) and ch not in self._workers:
                if len(self._workers) >= MAX_WORKERS:
                    self.gone = self.gone or "it started too many threads"
                    return
                self._workers.add(ch)
                start = True
            q.put(msg)                         # under the lock: an idle worker can't drop this queue meanwhile
        if start:
            threading.Thread(target=self._worker, args=(ch,), daemon=True, name=f"sf-{ch}").start()

    def _worker(self, ch: str) -> None:
        """Serves one thread of the other side (its requests, in order, in a thread of this side)."""
        self._local.ch = ch
        while True:
            msg = self._next(ch, idle=30)
            if msg is _IDLE:
                with self._lock:
                    q = self._queues.get(ch)
                    if q is None or q.empty():
                        self._workers.discard(ch)
                        self._queues.pop(ch, None)
                        return
                continue
            if msg is None:
                return
            if msg.get("k") == "q":
                self.serve_one(ch, msg)

    def serve_main(self, ch: str) -> None:
        """Serve channel `ch` (the other side's main thread) in this thread, until the connection ends."""
        self._local.ch = ch
        while True:
            msg = self._next(ch)
            if msg is None:
                return
            if msg is not _IDLE and msg.get("k") == "q":
                self.serve_one(ch, msg)

    def stop(self, reason: str) -> None:
        with self._lock:
            if self.gone is None:
                self.gone = reason
            queues = list(self._queues.values())
        try:
            self.sock.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass
        for q in queues:
            q.put(None)


def _unencodable(value):
    raise TypeError(f"can't send {type(value).__name__}")


def _installed(path: str) -> bool:
    import sysconfig

    if not path:
        return False
    places = tuple({os.path.realpath(p) + os.sep for k, p in sysconfig.get_paths().items()
                    if k in ("stdlib", "platstdlib", "purelib", "platlib") and p})
    return os.path.realpath(path).startswith(places)


def _resolve(module: str, qual: str, importing: bool):
    mod = sys.modules.get(module)
    if mod is None and importing:
        try:
            mod = importlib.import_module(module)
        except Exception:  # noqa: BLE001
            return None
    obj = mod
    for part in qual.split("."):
        obj = getattr(obj, part, None) if obj is not None else None
    return obj


def _import(name: str):
    module = importlib.import_module(name)
    return module, getattr(module, "__doc__", None)


# --------------------------------------------------------------------------------------------- the learner side

class _Output(io.TextIOBase):
    """sys.stdout / sys.stderr of the learner's process: kept until the next message, which carries it to the tests."""

    def __init__(self, name: str, sink: dict, lock: threading.Lock) -> None:
        self.name, self.sink, self.lock = name, sink, lock

    def writable(self) -> bool:
        return True

    @property
    def encoding(self) -> str:
        return "utf-8"

    def write(self, text) -> int:
        if not isinstance(text, str):
            raise TypeError(f"write() argument must be str, not {type(text).__name__}")
        with self.lock:
            parts = self.sink.setdefault(self.name, [])
            if sum(map(len, parts)) < MAX_OUTPUT:
                parts.append(text)
        return len(text)

    def flush(self) -> None:
        pass


def serve(fd: int, root: str, cwd: str) -> None:
    sock = socket.socket(fileno=fd)
    peer = Peer(sock, "l")
    sink: dict[str, list[str]] = {}
    lock = threading.Lock()
    sys.stdin = io.StringIO("")
    sys.stdout, sys.stderr = _Output("out", sink, lock), _Output("err", sink, lock)
    sys.argv = sys.argv[:1]

    def drain() -> dict | None:
        with lock:
            if not sink:
                return None
            out = {key: "".join(parts) for key, parts in sink.items()}
            sink.clear()
        return out

    def follow(msg: dict) -> None:
        env = msg.pop("env", None)
        if isinstance(env, dict):
            for key, value in env.items():
                if value is None:
                    os.environ.pop(str(key), None)
                else:
                    os.environ[str(key)] = str(value)
        where = msg.pop("cwd", None)
        if isinstance(where, str):
            try:
                os.chdir(where)
            except OSError:
                pass

    places = os.path.realpath(root) + os.sep
    platform = set()
    for mod in list(sys.modules.values()):
        for value in list(getattr(mod, "__dict__", {}).values()):
            if isinstance(value, type):
                platform.add(id(value))

    def trusted_class(c: type) -> bool:
        if id(c) in platform:
            return True
        mod = sys.modules.get(getattr(c, "__module__", "") or "")
        path = os.path.realpath(getattr(mod, "__file__", None) or "")
        return _installed(path) and not path.startswith(places)

    def show_traceback(exc: BaseException) -> str:
        frames = [f for f in traceback.extract_tb(exc.__traceback__)
                  if os.path.realpath(f.filename).startswith(places)]
        if not frames:
            return ""
        lines = traceback.format_list(frames[-6:])
        return "In your code:\n" + "".join(lines)

    peer.before_send = drain
    peer.on_receive = follow
    peer.trusted_class = trusted_class
    peer.show_traceback = show_traceback
    os.chdir(cwd)
    sys.path.insert(0, root)
    reader = threading.Thread(target=peer.run_reader, daemon=True, name="sf-reader")
    reader.start()
    peer.serve_main("t0")
    os._exit(0)


# --------------------------------------------------------------------------------------------- the checker side

class LearnerModules:
    """`import solution` (any of the learner's modules) in the tests gives a RemoteModule."""

    def __init__(self, peer: Peer, root: str, names: set[str]) -> None:
        self.peer, self.root, self.names = peer, root, names

    def find_spec(self, name, path=None, target=None):
        if name.partition(".")[0] not in self.names:
            return None
        base = os.path.join(self.root, *name.split("."))
        package = os.path.isdir(base)
        spec = importlib.machinery.ModuleSpec(name, self, is_package=package)
        origin = os.path.join(base, "__init__.py") if package else base + ".py"
        if os.path.isfile(origin):
            spec.origin, spec.has_location = origin, True
        return spec

    def create_module(self, spec):
        return RemoteModule(spec.name)

    def exec_module(self, module) -> None:
        target, doc = self.peer.request("import", (module.__name__,))
        own = _MODULE_DICT.__get__(module)
        own["_sf_target"] = target
        own["__doc__"] = doc if isinstance(doc, str) else None
        if module.__spec__ is not None and module.__spec__.has_location:
            own["__file__"] = module.__spec__.origin


def learner_module_names(root: str, exclude: set[str]) -> set[str]:
    names = set()
    try:
        entries = os.listdir(root)
    except OSError:
        return names
    for entry in entries:
        full = os.path.join(root, entry)
        if entry.endswith(".py") and os.path.isfile(full):
            name = entry[:-3]
        elif os.path.isdir(full) and any(f.endswith(".py") for f in os.listdir(full)):
            name = entry
        else:
            continue
        if not name.isidentifier() or name in exclude or name in sys.stdlib_module_names or name == "conftest":
            continue
        if name in sys.modules or importlib.util.find_spec(name) is not None:
            continue                            # the platform's own (or an installed) module wins, as before
        names.add(name)
    return names


def check(argv: list[str]) -> None:
    """The sealed test runner: pytest on the hidden tests, with the learner's modules as proxies. It reads a one-time
    secret from stdin, counts the outcomes itself and writes them, with the secret, to <out> once pytest returns."""
    import linecache

    nonce = sys.stdin.readline().strip()
    out_path, root, fd, limit, *args = argv
    import pytest
    from _pytest import tmpdir

    here = os.path.dirname(os.path.abspath(__file__))
    sys.path.insert(0, here)
    import _sf_strict_eq  # noqa: E402 - copied next to this file

    namespace: dict = {}
    exec(_sf_strict_eq.HELPER, namespace)
    snapshot, same_kind = namespace["_sf_make_same_kind"](untrusted=(Proxy, BoundMethod))
    snapshot()
    strict = types.ModuleType("_sf_strict")
    strict.same_kind = same_kind
    sys.modules["_sf_strict"] = strict

    peer = Peer(socket.socket(fileno=int(fd)), "t", guard=True, deadline=time.monotonic() + float(limit))
    raw = getattr(os.environ, "_data", None)            # the bytes behind os.environ: copied and compared at C speed
    raw_sent = dict(raw) if isinstance(raw, dict) else None
    env_sent = dict(os.environ)
    cwd_sent = [os.getcwd()]

    def follow() -> dict | None:
        extra: dict = {}
        if raw_sent is None or raw != raw_sent:
            env = dict(os.environ)
            if env != env_sent:
                extra["env"] = {k: v for k, v in env.items() if env_sent.get(k) != v}
                extra["env"].update({k: None for k in env_sent if k not in env})
                env_sent.clear()
                env_sent.update(env)
            if raw_sent is not None:
                raw_sent.clear()
                raw_sent.update(raw)
        try:
            where = os.getcwd()
        except OSError:
            where = cwd_sent[0]
        if where != cwd_sent[0]:
            extra["cwd"] = cwd_sent[0] = where
        return extra

    def replay(msg: dict) -> None:
        if isinstance(msg.get("out"), str):
            sys.stdout.write(msg["out"])
        if isinstance(msg.get("err"), str):
            sys.stderr.write(msg["err"])

    peer.before_send = follow
    peer.on_handle = replay
    threading.Thread(target=peer.run_reader, daemon=True, name="sf-reader").start()

    tests = [a for a in args if a.endswith(".py") or os.path.isdir(a)]
    hidden = set()
    for t in tests:
        folder = t if os.path.isdir(t) else os.path.dirname(t)
        hidden.update(f[:-3] for f in os.listdir(folder) if f.endswith(".py"))
    LEARNER_MODULES.update(learner_module_names(root, hidden))
    sys.meta_path.insert(0, LearnerModules(peer, root, LEARNER_MODULES))

    original_mktemp = tmpdir.TempPathFactory.mktemp

    def mktemp(self, basename, numbered=True):         # tmp_path is shared with the learner's process
        path = original_mktemp(self, basename, numbered)
        for folder in (self.getbasetemp(), path):
            os.chmod(folder, 0o777)
        return path

    tmpdir.TempPathFactory.mktemp = mktemp
    counts = {"passed": 0, "failed": 0, "errors": 0, "skipped": 0, "collected": 0}

    class Count:
        def pytest_collection_finish(self, session):
            counts["collected"] = len(session.items)
            for t in tests:                             # the tests are in memory now: off the disk
                folder = t if os.path.isdir(t) else os.path.dirname(t)
                for name in os.listdir(folder):
                    path = os.path.join(folder, name)
                    if name.endswith(".py") and os.path.isfile(path):
                        with open(path, encoding="utf-8") as fh:
                            lines = fh.read().splitlines(True)
                        linecache.cache[path] = (sum(map(len, lines)), None, lines, path)
                        os.unlink(path)

        def pytest_collectreport(self, report):
            if report.failed:
                counts["errors"] += 1

        def pytest_runtest_logreport(self, report):
            if report.failed:
                counts["failed" if report.when == "call" else "errors"] += 1
            elif report.passed and report.when == "call":
                counts["passed"] += 1
            elif report.skipped:
                counts["skipped"] += 1

    code = int(pytest.main(args, plugins=[Count()]))
    stopped = peer.gone
    peer.stop("finished")
    with open(out_path, "w", encoding="utf-8") as fh:
        fh.write(json.dumps({"nonce": nonce, "exit": code, "stopped": stopped, **counts}))
    sys.stdout.flush()
    sys.stderr.flush()
    os._exit(0)


if __name__ == "__main__" and len(sys.argv) > 1:
    if sys.argv[1] == "serve":
        serve(int(sys.argv[2]), sys.argv[3], sys.argv[4])
    elif sys.argv[1] == "check":
        check(sys.argv[2:])
