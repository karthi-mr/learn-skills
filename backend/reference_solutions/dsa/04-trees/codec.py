"""Serialising and deserialising a tree."""

from tree_node import TreeNode


def serialize(root):
    out, stack = [], [root]
    while stack:
        n = stack.pop()
        if not n:
            out.append("#")
            continue
        out.append(str(n.val))
        stack.append(n.right)
        stack.append(n.left)
    return ",".join(out)


def deserialize(data):
    vals = iter(data.split(","))

    def dfs():
        v = next(vals)
        if v == "#":
            return None
        node = TreeNode(int(v))
        node.left = dfs()
        node.right = dfs()
        return node

    return dfs()
