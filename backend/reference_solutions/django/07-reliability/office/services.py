"""Selling and refunding tickets."""
from functools import partial

from django.core.cache import cache
from django.core.mail import send_mail
from django.db import IntegrityError, transaction

from .models import Order, Ticket
from .offers import total_price


class OfficeError(Exception):
    """The ticket office can't do that. The message says why."""


class SeatTaken(OfficeError):
    """At least one of the seats is already sold."""


def _key(show_id):
    return f"free-seats-{show_id}"


def _confirm(order, seats):
    send_mail("Your tickets", f"{order.show}: seats {', '.join(map(str, sorted(seats)))}. Total: {order.total}", None, [order.email])


def sell(show, seats, email, code="", today=None):
    """Sell all of these seats in one order, or none of them."""
    if not seats or len(set(seats)) != len(seats) or not all(1 <= seat <= show.seats for seat in seats):
        raise OfficeError("Choose different seats that exist.")
    try:
        with transaction.atomic():
            order = Order.objects.create(show=show, email=email, total=total_price(show, len(seats), code, today))
            for seat in seats:
                Ticket.objects.create(order=order, show=show, seat=seat)
            transaction.on_commit(partial(cache.delete, _key(show.pk)))
            transaction.on_commit(partial(_confirm, order, seats))
    except IntegrityError as error:
        raise SeatTaken("One of these seats is already sold.") from error
    return order


def refund(order):
    """Take the tickets back, so their seats can be sold again."""
    with transaction.atomic():
        if not Order.objects.filter(pk=order.pk, is_refunded=False).update(is_refunded=True):
            raise OfficeError("This order was already refunded.")
        order.tickets.all().delete()
        transaction.on_commit(partial(cache.delete, _key(order.show_id)))
    order.is_refunded = True


def free_seats(show):
    """How many seats are free. The number is kept in the cache."""
    return cache.get_or_set(_key(show.pk), lambda: show.seats - show.tickets.count(), 60)
