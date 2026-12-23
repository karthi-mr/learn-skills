"""Something to look at when you start the site. (given)"""
from django.contrib.auth.models import Permission, User

from .models import Ticket


def add_demo_data():
    if User.objects.exists():
        return
    asha = User.objects.create_user("asha", "asha@example.com", "help-desk-1")      # only for this practice site
    agent = User.objects.create_user("noor", "noor@example.com", "help-desk-2")
    agent.user_permissions.add(Permission.objects.get(codename="handle_ticket"))
    Ticket.objects.create(customer=asha, title="The printer is silent", description="It has been quiet since Monday.")
