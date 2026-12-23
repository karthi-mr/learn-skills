"""Something to look at when you start the site. (given)"""
from datetime import date

from django.contrib.auth.models import User

from .models import Event


def add_demo_data():
    if Event.objects.exists():
        return
    Event.objects.create(title="Pottery Evening", starts_on=date(2027, 3, 5), places=6)
    Event.objects.create(title="Bird Walk", starts_on=date(2027, 4, 11), places=20)
    User.objects.create_superuser("admin", password="admin")      # only for this practice site
