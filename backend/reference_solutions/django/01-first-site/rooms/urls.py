"""The rooms app's URLs."""
from django.urls import path

from . import views

app_name = "rooms"
urlpatterns = [
    path("", views.home, name="home"),
    path("rooms/", views.room_list, name="list"),
    path("rooms/<int:room_id>/", views.room_detail, name="detail"),
    path("rooms/<int:room_id>/book/", views.book, name="book"),
    path("room/<int:room_id>/", views.old_room),
]
