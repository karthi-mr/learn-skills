"""The shop's "database" and mail service. Leave this file as it is."""

from datetime import date

_orders = {}
_mails = []


def save_order(email, items):
    order_id = len(_orders) + 1
    _orders[order_id] = {"id": order_id, "email": email, "date": date(2026, 1, 5), "items": items}
    return order_id


def get_order(order_id):
    if order_id not in _orders:
        raise LookupError(f"no order {order_id}")
    return _orders[order_id]


def send_mail(to, subject):
    _mails.append((to, subject))


def sent_mails():
    return list(_mails)


def reset():
    _orders.clear()
    _mails.clear()
