"""Lets pytest run Django's TestCase with a database in memory. (given)"""
import os

os.environ["DB_NAME"] = ":memory:"

import wsgi  # noqa: E402, F401  (starts Django and makes the tables)
from django.test.utils import setup_test_environment  # noqa: E402

setup_test_environment()
