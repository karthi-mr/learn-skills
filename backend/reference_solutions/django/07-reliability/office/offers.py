"""What tickets cost. (given: test this file, don't change it)"""
from decimal import Decimal

from .models import Voucher

GROUP_SIZE = 10
GROUP_PERCENT = 15


class VoucherError(Exception):
    """The voucher can't be used. The message says why."""


def voucher_percent(code, today):
    """The voucher's discount in percent. Upper and lower case don't matter."""
    voucher = Voucher.objects.filter(code__iexact=code).first()
    if voucher is None:
        raise VoucherError("We don't know this voucher.")
    if today > voucher.valid_until:
        raise VoucherError("This voucher has expired.")
    return voucher.percent


def total_price(show, count, code="", today=None):
    """The price for `count` tickets. Groups of 10 or more get 15% off.

    With a voucher as well, the better of the two discounts counts, never both.
    """
    group = GROUP_PERCENT if count >= GROUP_SIZE else 0
    voucher = voucher_percent(code, today) if code else 0
    percent = max(group, voucher)
    return (Decimal(show.price) * count * (100 - percent) / 100).quantize(Decimal("0.01"))
