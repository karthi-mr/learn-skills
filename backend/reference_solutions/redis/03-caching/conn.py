"""Gives every module the same Redis client. DO NOT RENAME — the tests use get_client() too.

The course runs on fakeredis (Redis in memory). To use a real server instead:
    import redis
    def get_client():
        return redis.Redis(host="localhost", port=6379, decode_responses=True)
"""
import fakeredis

_server = fakeredis.FakeServer()


def get_client():
    return fakeredis.FakeRedis(server=_server, decode_responses=True)
