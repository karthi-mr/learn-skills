"""What the library does with its tables."""
from datetime import timedelta

from django.db.models import Count, F, Q

from .models import Author, Book, Loan

LOAN_DAYS = 21


class LibraryError(Exception):
    """The library can't do that. The message says why."""


def books_with_free(books=None):
    """Books with an extra value `free`: copies that aren't lent out."""
    books = Book.objects.all() if books is None else books
    lent = Count("loans", filter=Q(loans__returned_on__isnull=True))
    return books.select_related("author").annotate(free=F("copies") - lent)


def search(text="", only_free=False):
    """Books whose title or author contains the text, sorted by title."""
    found = books_with_free(Book.objects.filter(Q(title__icontains=text) | Q(author__name__icontains=text)))
    return (found.filter(free__gt=0) if only_free else found).order_by("title")


def lend(book, member, today):
    """Lend one copy for 21 days and return the Loan."""
    if Loan.objects.filter(book=book, member=member, returned_on__isnull=True).exists():
        raise LibraryError(f"{member} already has {book}")
    if books_with_free().get(pk=book.pk).free < 1:
        raise LibraryError(f"No free copy of {book}")
    return Loan.objects.create(book=book, member=member, due_on=today + timedelta(days=LOAN_DAYS))


def give_back(loan, today):
    """Mark a loan as returned."""
    if loan.returned_on:
        raise LibraryError("This loan was already returned")
    loan.returned_on = today
    loan.save()


def overdue(today):
    """Open loans whose due date has passed, the oldest first."""
    return Loan.objects.filter(returned_on__isnull=True, due_on__lt=today).select_related("book", "member").order_by("due_on")


def author_stats():
    """[{"name", "books", "loans"}] for every author: most loans first, then by name."""
    stats = Author.objects.annotate(n_books=Count("books", distinct=True), n_loans=Count("books__loans", distinct=True))
    return [{"name": a.name, "books": a.n_books, "loans": a.n_loans} for a in stats.order_by("-n_loans", "name")]
