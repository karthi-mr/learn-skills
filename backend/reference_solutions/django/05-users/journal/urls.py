"""The journal app's URLs. (given)"""
from django.urls import path

from . import views

app_name = "journal"
urlpatterns = [
    path("", views.entry_list, name="list"),
    path("join/", views.join, name="join"),
    path("shared/", views.shared, name="shared"),
    path("new/", views.create, name="create"),
    path("entries/<int:pk>/", views.detail, name="detail"),
    path("entries/<int:pk>/edit/", views.edit, name="edit"),
    path("entries/<int:pk>/delete/", views.delete, name="delete"),
    path("entries/<int:pk>/hide/", views.hide, name="hide"),
]
