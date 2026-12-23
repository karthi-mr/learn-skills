"""The pages' addresses. (given)"""
from django.urls import path

from . import views

app_name = "desk"
urlpatterns = [
    path("", views.ticket_list, name="list"),
    path("new/", views.create, name="create"),
    path("tickets/<int:pk>/", views.detail, name="detail"),
    path("tickets/<int:pk>/reply/", views.reply, name="reply"),
    path("tickets/<int:pk>/take/", views.take, name="take"),
    path("tickets/<int:pk>/solve/", views.solve, name="solve"),
]
