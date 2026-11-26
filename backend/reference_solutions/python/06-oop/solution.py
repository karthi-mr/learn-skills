import math
from abc import ABC, abstractmethod
from dataclasses import dataclass


class BookNotAvailableError(Exception):
    pass


class MemberLimitError(Exception):
    pass


@dataclass(frozen=True)
class Book:
    title: str
    author: str
    isbn: str
    year: int

    def __post_init__(self):
        if not (self.isbn.isdigit() and len(self.isbn) == 13):
            raise ValueError(f"invalid ISBN-13: {self.isbn!r}")


class Member:
    MAX_BOOKS = 3

    def __init__(self, name: str, member_id: int):
        self.name = name
        self.member_id = member_id
        self.borrowed: list[str] = []

    @property
    def name(self) -> str:
        return self._name

    @name.setter
    def name(self, value: str) -> None:
        value = value.strip()
        if not value:
            raise ValueError("name must not be empty")
        self._name = value


class Library:
    def __init__(self):
        self._books: dict[str, Book] = {}
        self._loans: dict[str, Member] = {}

    @classmethod
    def from_records(cls, records: list[dict]) -> "Library":
        lib = cls()
        for r in records:
            lib.add_book(Book(**r))
        return lib

    def add_book(self, book: Book) -> None:
        if book.isbn in self._books:
            raise ValueError(f"duplicate ISBN {book.isbn}")
        self._books[book.isbn] = book

    def __len__(self) -> int:
        return len(self._books)

    def __contains__(self, item) -> bool:
        isbn = item.isbn if isinstance(item, Book) else item
        return isbn in self._books

    def __iter__(self):
        return iter(sorted(self._books.values(), key=lambda b: b.title))

    def checkout(self, isbn: str, member: Member) -> None:
        if isbn not in self._books or isbn in self._loans:
            raise BookNotAvailableError(isbn)
        if len(member.borrowed) >= Member.MAX_BOOKS:
            raise MemberLimitError(member.name)
        self._loans[isbn] = member
        member.borrowed.append(isbn)

    def return_book(self, isbn: str, member: Member) -> None:
        if isbn not in member.borrowed:
            raise ValueError(f"{member.name} doesn't have {isbn}")
        member.borrowed.remove(isbn)
        del self._loans[isbn]

    def available(self) -> list[Book]:
        return [b for b in self if b.isbn not in self._loans]


class Vector:
    def __init__(self, x, y):
        self.x, self.y = x, y

    def __repr__(self):
        return f"Vector({self.x!r}, {self.y!r})"

    def __eq__(self, other):
        if not isinstance(other, Vector):
            return NotImplemented
        return (self.x, self.y) == (other.x, other.y)

    def __hash__(self):
        return hash((self.x, self.y))

    def __add__(self, other):
        return Vector(self.x + other.x, self.y + other.y)

    def __sub__(self, other):
        return Vector(self.x - other.x, self.y - other.y)

    def __mul__(self, k):
        return Vector(self.x * k, self.y * k)

    __rmul__ = __mul__

    def __abs__(self):
        return math.hypot(self.x, self.y)


class Shape(ABC):
    @abstractmethod
    def area(self) -> float: ...

    @abstractmethod
    def perimeter(self) -> float: ...

    def describe(self) -> str:
        return f"{type(self).__name__}: area={self.area():.2f}, perimeter={self.perimeter():.2f}"


class Rectangle(Shape):
    def __init__(self, w, h):
        self.w, self.h = w, h

    def area(self):
        return self.w * self.h

    def perimeter(self):
        return 2 * (self.w + self.h)


class Square(Rectangle):
    def __init__(self, side):
        super().__init__(side, side)


class Circle(Shape):
    def __init__(self, r):
        self.r = r

    def area(self):
        return math.pi * self.r ** 2

    def perimeter(self):
        return 2 * math.pi * self.r
