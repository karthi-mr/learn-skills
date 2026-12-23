"""The library's page."""
from django.http import JsonResponse

from . import services


def book_list(request):
    books = services.search(request.GET.get("q", ""))
    return JsonResponse({"books": [
        {"title": book.title, "author": book.author.name, "year": book.year, "free": book.free} for book in books
    ]})
