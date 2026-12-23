"""The project's URLs. (given)"""
from django.urls import path

from office import views

urlpatterns = [
    path("shows/", views.show_list, name="shows"),
]
