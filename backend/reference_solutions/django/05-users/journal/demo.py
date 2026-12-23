"""Something to look at when you start the site. (given)"""
from django.contrib.auth.models import User

from .models import Entry


def add_demo_data():
    if User.objects.exists():
        return
    asha = User.objects.create_user("asha", password="journal-1")      # only for this practice site
    User.objects.create_user("ben", password="journal-2")
    Entry.objects.create(owner=asha, title="First day", text="The new journal works.")
    Entry.objects.create(owner=asha, title="A good soup", text="Lentils, cumin, lemon.", is_shared=True)
