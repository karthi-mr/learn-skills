"""Events and the people who signed up. (given)"""
from django.db import models
from django.db.models import Sum


class Event(models.Model):
    title = models.CharField(max_length=120)
    starts_on = models.DateField()
    places = models.PositiveIntegerField()

    class Meta:
        ordering = ["starts_on", "title"]

    def __str__(self):
        return self.title

    def free_places(self):
        """Places that are left. Everybody who signs up needs one, and one for each guest."""
        guests = self.signups.aggregate(total=Sum("guests"))["total"] or 0
        return self.places - self.signups.count() - guests


class SignUp(models.Model):
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name="signups")
    name = models.CharField(max_length=80)
    email = models.EmailField()
    guests = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["name"]
        constraints = [models.UniqueConstraint(fields=["event", "email"], name="one_signup_per_email")]

    def __str__(self):
        return f"{self.name} ({self.event})"
