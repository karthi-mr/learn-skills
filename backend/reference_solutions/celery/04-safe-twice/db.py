"""The wallet's database and Redis. Leave this file as it is.

connect()   a new connection. "with connect() as con:" commits at the end, or rolls back after an exception
redis       a client for a Redis server that lives in memory
"""

import os
import sqlite3
import tempfile

import fakeredis
from celery.signals import before_task_publish

_path = os.path.join(tempfile.mkdtemp(), "wallet.db")
_seen = []
redis = fakeredis.FakeRedis(decode_responses=True)


def connect():
    return sqlite3.connect(_path, timeout=20)


def reset():
    con = connect()
    con.executescript("""
        DROP TABLE IF EXISTS wallets; DROP TABLE IF EXISTS payments; DROP TABLE IF EXISTS orders;
        CREATE TABLE wallets (user TEXT PRIMARY KEY, cents INTEGER);
        CREATE TABLE payments (id TEXT PRIMARY KEY, user TEXT, cents INTEGER);
        CREATE TABLE orders (id INTEGER PRIMARY KEY, user TEXT, cents INTEGER, status TEXT);
    """)
    con.close()
    redis.flushall()
    _seen.clear()


def query(sql, *values):
    con = connect()
    rows = con.execute(sql, values).fetchall()
    con.close()
    return rows


def run(sql, *values):
    con = connect()
    with con:
        con.execute(sql, values)
    con.close()


@before_task_publish.connect
def _look(**_):
    _seen.append([status for (status,) in query("SELECT status FROM orders ORDER BY id")])


def seen_when_queued():
    """The orders' states that others could see each time a job was queued."""
    return list(_seen)


reset()
