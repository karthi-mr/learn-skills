"""The programme as JSON. (given)"""
from django.http import JsonResponse

from .models import Show
from .services import free_seats


def show_list(request):
    return JsonResponse({"shows": [{"title": s.title, "price": s.price, "free": free_seats(s)} for s in Show.objects.all()]})
