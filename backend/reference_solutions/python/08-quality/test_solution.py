import pytest

from solution import Inventory, Item, first, parse_line


@pytest.fixture
def inv():
    inventory = Inventory()
    inventory.add(Item("pen", 1.5, 10))
    return inventory


def test_parse_line():
    assert parse_line("mug, 3, 2") == Item("mug", 3.0, 2)


def test_parse_line_invalid():
    with pytest.raises(ValueError):
        parse_line("mug, x, 2")


def test_total(inv):
    assert inv.total_value() == 15.0


def test_remove_too_many(inv):
    with pytest.raises(ValueError):
        inv.remove("pen", 11)


def test_first():
    assert first([]) is None and first([1, 2]) == 1
