"""Tests for office/offers.py."""
from datetime import date
from decimal import Decimal

from django.test import TestCase

from .models import Show, Voucher
from .offers import VoucherError, total_price

LAST_DAY = date(2027, 5, 31)


class TotalPriceTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.show = Show.objects.create(title="Hamlet", price=Decimal("20.00"), seats=40)
        Voucher.objects.create(code="SPRING", percent=20, valid_until=LAST_DAY)
        Voucher.objects.create(code="SMALL", percent=5, valid_until=LAST_DAY)

    def test_one_ticket(self):
        self.assertEqual(total_price(self.show, 1), Decimal("20.00"))

    def test_nine_are_no_group(self):
        self.assertEqual(total_price(self.show, 9), Decimal("180.00"))

    def test_ten_are_a_group(self):
        self.assertEqual(total_price(self.show, 10), Decimal("170.00"))

    def test_voucher_in_any_case(self):
        for code in ("SPRING", "spring"):
            with self.subTest(code=code):
                self.assertEqual(total_price(self.show, 2, code, LAST_DAY), Decimal("32.00"))

    def test_better_discount_counts(self):
        self.assertEqual(total_price(self.show, 10, "SPRING", LAST_DAY), Decimal("160.00"))
        self.assertEqual(total_price(self.show, 10, "SMALL", LAST_DAY), Decimal("170.00"))

    def test_expired_voucher(self):
        with self.assertRaises(VoucherError):
            total_price(self.show, 1, "SPRING", date(2027, 6, 1))

    def test_unknown_voucher(self):
        with self.assertRaises(VoucherError):
            total_price(self.show, 1, "NOPE", LAST_DAY)
