"""Connects to MongoDB. Keep this file as it is: the tests use get_db() too.

MONGODB_URI is set for you here. On your own computer it's usually mongodb://localhost:27017.
"""
import os

from pymongo import MongoClient

_client = MongoClient(os.environ["MONGODB_URI"])


def get_db():
    return _client.contact_book
