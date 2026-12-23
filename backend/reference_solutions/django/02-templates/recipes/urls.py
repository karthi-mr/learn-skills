"""The recipes app's URLs. (given)"""
from django.urls import path

from . import views

app_name = "recipes"
urlpatterns = [
    path("", views.index, name="index"),
    path("tags/<slug:tag>/", views.by_tag, name="tag"),
    path("recipes/<slug:slug>/", views.detail, name="detail"),
]
