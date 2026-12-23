"""The rooms app's views."""
from django.http import Http404, HttpResponse, JsonResponse
from django.shortcuts import redirect
from django.urls import reverse
from django.utils.html import format_html_join
from django.views.decorators.http import require_POST

from .data import BOOKINGS, ROOMS, find_room


def _room_or_404(room_id):
    room = find_room(room_id)
    if room is None:
        raise Http404("No such room")
    return room


def home(request):
    rooms = sorted(ROOMS, key=lambda room: room["name"])
    items = format_html_join("", '<li><a href="{}">{}</a></li>',
                             ((reverse("rooms:detail", args=[room["id"]]), room["name"]) for room in rooms))
    return HttpResponse(f"<h1>Study rooms</h1><ul>{items}</ul>")


def room_list(request):
    q = request.GET.get("q", "").strip().lower()
    try:
        seats = int(request.GET.get("seats", 0))
    except ValueError:
        return JsonResponse({"error": "seats must be a whole number"}, status=400)
    found = [room for room in ROOMS if room["seats"] >= seats and q in room["name"].lower()]
    return JsonResponse({"count": len(found), "rooms": found})


def room_detail(request, room_id):
    room = _room_or_404(room_id)
    return JsonResponse({**room, "booked_by": BOOKINGS.get(room_id), "book_url": reverse("rooms:book", args=[room_id])})


@require_POST
def book(request, room_id):
    room = _room_or_404(room_id)
    name = request.POST.get("name", "").strip()
    if not name:
        return JsonResponse({"error": "name is required"}, status=400)
    if room_id in BOOKINGS:
        return JsonResponse({"error": f"{room['name']} is already booked"}, status=409)
    BOOKINGS[room_id] = name
    return JsonResponse({"room": room["name"], "booked_by": name}, status=201)


def old_room(request, room_id):
    return redirect("rooms:detail", room_id=room_id, permanent=True)
