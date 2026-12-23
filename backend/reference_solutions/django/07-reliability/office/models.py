"""Shows, orders, tickets and vouchers. (given)"""
from django.db import models


class Show(models.Model):
    title = models.CharField(max_length=120)
    price = models.DecimalField(max_digits=8, decimal_places=2)
    seats = models.PositiveIntegerField()                              # numbered 1, 2, … seats

    class Meta:
        ordering = ["title"]

    def __str__(self):
        return self.title


class Order(models.Model):
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="orders")
    email = models.EmailField()
    total = models.DecimalField(max_digits=10, decimal_places=2)
    is_refunded = models.BooleanField(default=False)


class Ticket(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="tickets")
    show = models.ForeignKey(Show, on_delete=models.CASCADE, related_name="tickets")
    seat = models.PositiveIntegerField()

    class Meta:
        ordering = ["seat"]
        constraints = [models.UniqueConstraint(fields=["show", "seat"], name="one_ticket_per_seat")]


class Voucher(models.Model):
    code = models.CharField(max_length=20, unique=True)
    percent = models.PositiveIntegerField()
    valid_until = models.DateField()                                   # the last day it can be used
