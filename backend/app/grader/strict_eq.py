"""Strict `==` in hidden checks: a learner's object can't pass for a plain value.

Hidden unit tests and notebook checks compare with `==`, which lets submitted code answer for itself: an object whose
`__eq__` always returns True would "equal" every expected value. (Notebook checks run in the learner's process; hidden
unit tests mostly run in a checker process where the learner's objects are proxies — unit_rpc.py — and a proxy always
counts as the learner's object here.) Before a hidden test or check runs, `strict_asserts` rewrites each
`assert left == right` into

    assert SAME((_l := left), (_r := right)) and _l == _r

(each side is still evaluated once, and pytest's failure message still shows the two values). `SAME` (HELPER below,
run inside the sandbox) only says no when one side is a plain value — a number, string, list, dict… or an object of
an installed library — and the other is an object whose `==` comes from the learner's own code, at any depth inside
lists, tuples and dicts. Two of the learner's own objects are still compared by their `==`, as the test intends.
"""

from __future__ import annotations

import ast

NAME = "_sf_same_kind"


def strict_asserts(source: str, filename: str = "<hidden>", import_from: str | None = None) -> str:
    """`source` with every `assert a == b` made strict; unchanged if it can't be rewritten safely.
    import_from: a module that provides `same_kind`, imported first (pytest files); otherwise the caller puts NAME in
    the namespace (notebook checks)."""
    try:
        tree = ast.parse(source, filename=filename)
    except SyntaxError:
        return source
    count = 0

    class Compares(ast.NodeTransformer):
        def visit_Lambda(self, node: ast.Lambda) -> ast.Lambda:
            return node                                        # its own scope; leave it alone

        def visit_Compare(self, node: ast.Compare) -> ast.AST:
            nonlocal count
            self.generic_visit(node)
            if len(node.ops) != 1 or not isinstance(node.ops[0], ast.Eq):
                return node
            left, right = f"_sf_l{count}", f"_sf_r{count}"
            count += 1
            check = ast.Call(ast.Name(NAME, ast.Load()), [
                ast.NamedExpr(ast.Name(left, ast.Store()), node.left),
                ast.NamedExpr(ast.Name(right, ast.Store()), node.comparators[0]),
            ], [])
            same = ast.Compare(ast.Name(left, ast.Load()), [ast.Eq()], [ast.Name(right, ast.Load())])
            return ast.copy_location(ast.BoolOp(ast.And(), [check, same]), node)

    class Asserts(ast.NodeTransformer):
        def visit_Assert(self, node: ast.Assert) -> ast.Assert:
            node.test = Compares().visit(node.test)
            return node

    tree = Asserts().visit(tree)
    if not count:
        return source
    if import_from:
        at = 0
        for i, stmt in enumerate(tree.body):
            if (isinstance(stmt, ast.ImportFrom) and stmt.module == "__future__") or (
                    i == 0 and isinstance(stmt, ast.Expr) and isinstance(stmt.value, ast.Constant)):
                at = i + 1
        tree.body.insert(at, ast.ImportFrom(import_from, [ast.alias("same_kind", NAME)], 0))
    ast.fix_missing_locations(tree)
    try:
        text = ast.unparse(tree)
        compile(text, filename, "exec")
    except (SyntaxError, ValueError):                        # e.g. a walrus where Python doesn't allow one
        return source
    return text


# Runs in the sandbox (pytest runner and notebook harness). `boot()` is called before any learner code is imported:
# the classes loaded by then are trusted, and so are classes that installed packages define later.
HELPER = r'''
def _sf_make_same_kind(untrusted=()):
    # untrusted: classes whose objects always count as the learner's (the checker's proxies, see unit_rpc.py)
    import sys, sysconfig, os
    HEAP = 1 << 9                                            # Py_TPFLAGS_HEAPTYPE: a class made by Python code
    boot = set()
    places = tuple({os.path.realpath(p) + os.sep for k, p in sysconfig.get_paths().items()
                    if k in ("stdlib", "platstdlib", "purelib", "platlib") and p})

    def snapshot():
        for mod in list(sys.modules.values()):
            for value in list(getattr(mod, "__dict__", {}).values()):
                if type(value) is type or isinstance(value, type):
                    boot.add(id(value))

    def installed(cls):
        mod = sys.modules.get(type.__getattribute__(cls, "__module__"))
        path = getattr(mod, "__file__", None) or ""
        if not path or not os.path.realpath(path).startswith(places):
            return False
        obj = mod
        for part in type.__getattribute__(cls, "__qualname__").split("."):
            obj = getattr(obj, part, None) if obj is not None else None
        return obj is cls

    def trusted(cls):
        return not (type.__getattribute__(cls, "__flags__") & HEAP) or id(cls) in boot or installed(cls)

    def honest(x):
        # where this value's == comes from: Python itself, an installed library, or code loaded before the learner's
        if untrusted and isinstance(x, untrusted):
            return False
        for cls in type.__getattribute__(type(x), "__mro__"):
            if "__eq__" in type.__getattribute__(cls, "__dict__"):
                return trusted(cls)
        return True

    def same_kind(a, b, depth=0):
        try:
            ha, hb = honest(a), honest(b)
            if ha != hb:
                return False                                 # one side is the learner's object, the other a plain value
            if not ha or depth > 40:
                return True                                  # both are the learner's own objects: their == decides
            seqs = (list, tuple)
            if issubclass(type(a), seqs) and issubclass(type(b), seqs):
                return len(a) != len(b) or all(same_kind(x, y, depth + 1) for x, y in zip(a, b))
            if issubclass(type(a), dict) and issubclass(type(b), dict):
                return all(same_kind(a[k], b[k], depth + 1) for k in list(b) if k in a)
            if issubclass(type(a), (set, frozenset)) and issubclass(type(b), (set, frozenset)):
                return all(honest(x) for x in a) == all(honest(x) for x in b)
            return True
        except Exception:
            return True                                      # can't tell: leave it to ==

    return snapshot, same_kind
'''
