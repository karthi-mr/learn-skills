"""Tests for the help desk."""
from django.contrib.auth.models import Permission, User
from django.core import mail
from django.core.exceptions import PermissionDenied
from django.test import TestCase

from . import services
from .models import Ticket


class DeskTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.asha = User.objects.create_user("asha", "asha@example.com")
        cls.ben = User.objects.create_user("ben", "ben@example.com")
        cls.noor = User.objects.create_user("noor", "noor@example.com")
        cls.noor.user_permissions.add(Permission.objects.get(codename="handle_ticket"))
        cls.ticket = Ticket.objects.create(customer=cls.asha, title="Printer", description="Silent")

    def test_strangers_must_sign_in(self):
        self.assertRedirects(self.client.get("/"), "/login/?next=/")

    def test_customers_see_only_their_tickets(self):
        self.client.force_login(self.ben)
        self.assertNotContains(self.client.get("/"), "Printer")
        self.assertEqual(self.client.get(f"/tickets/{self.ticket.pk}/").status_code, 404)

    def test_agents_see_all_tickets(self):
        self.client.force_login(self.noor)
        self.assertContains(self.client.get("/"), "Printer")

    def test_new_ticket(self):
        self.client.force_login(self.ben)
        self.client.post("/new/", {"title": "Mouse", "description": "Gone"})
        self.assertEqual(Ticket.objects.get(title="Mouse").customer, self.ben)

    def test_internal_notes_stay_internal(self):
        services.reply(self.ticket, self.noor, "Secret", is_internal=True)
        self.client.force_login(self.asha)
        self.assertNotContains(self.client.get(f"/tickets/{self.ticket.pk}/"), "Secret")

    def test_customers_cannot_take_tickets(self):
        with self.assertRaises(PermissionDenied):
            services.take(self.ticket, self.asha)

    def test_reply_opens_a_solved_ticket(self):
        services.solve(self.ticket, self.noor)
        services.reply(self.ticket, self.asha, "Still silent")
        self.assertEqual(self.ticket.status, "open")

    def test_customer_gets_an_email(self):
        with self.captureOnCommitCallbacks(execute=True):
            services.reply(self.ticket, self.noor, "Is it plugged in?")
        self.assertEqual(mail.outbox[0].to, ["asha@example.com"])
