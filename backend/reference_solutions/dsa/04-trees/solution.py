"""Phase 4 — Tree Workshop (reference solution)."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   tree_node.py           The binary-tree node
#   traversals.py          Tree traversals
#   binary_trees.py        Binary-tree problems: BST check, diameter, LCA, building from traversals
#   codec.py               Serialising and deserialising a tree
#   median_finder.py       A running median with two heaps
#   trie.py                A prefix tree
#   fenwick.py             A Fenwick (binary indexed) tree

from tree_node import TreeNode
from traversals import inorder_iterative, level_order
from binary_trees import is_valid_bst, diameter, lowest_common_ancestor, build_tree
from codec import serialize, deserialize
from median_finder import MedianFinder
from trie import _Node, Trie
from fenwick import Fenwick

__all__ = [
    "TreeNode",
    "inorder_iterative",
    "level_order",
    "is_valid_bst",
    "diameter",
    "lowest_common_ancestor",
    "build_tree",
    "serialize",
    "deserialize",
    "MedianFinder",
    "_Node",
    "Trie",
    "Fenwick",
]
