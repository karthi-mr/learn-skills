"""The project's URLs: everything is handled by the recipes app."""
from django.urls import include, path

urlpatterns = [
    path("", include("recipes.urls")),
]
