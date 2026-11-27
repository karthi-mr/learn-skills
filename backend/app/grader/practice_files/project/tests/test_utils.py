from src.utils import money, slug


def test_money():
    assert money(1234.5) == "$1,234.50"


def test_slug():
    assert slug("Hello World") == "hello-world"
