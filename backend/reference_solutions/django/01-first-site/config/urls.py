"""The project's URLs: everything is handled by the rooms app."""
from django.urls import include, path

urlpatterns = [
    path("", include("rooms.urls")),
]
