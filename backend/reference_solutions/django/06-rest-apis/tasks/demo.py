"""Something to look at when you start the site. (given)"""
from django.contrib.auth.models import User

from .models import Task


def add_demo_data():
    if User.objects.exists():
        return
    asha = User.objects.create_user("asha", password="tasks-1")      # only for this practice site
    Task.objects.create(owner=asha, title="Water the plants", priority=1)
    Task.objects.create(owner=asha, title="Buy stamps", is_done=True)
