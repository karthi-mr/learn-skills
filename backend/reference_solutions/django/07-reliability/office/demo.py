"""Something to look at when you start the site. (given)"""
from datetime import date

from .models import Show, Voucher


def add_demo_data():
    if Show.objects.exists():
        return
    Show.objects.create(title="Hamlet", price=20, seats=40)
    Show.objects.create(title="Jazz Night", price=12, seats=25)
    Voucher.objects.create(code="SPRING", percent=20, valid_until=date(2030, 5, 31))
