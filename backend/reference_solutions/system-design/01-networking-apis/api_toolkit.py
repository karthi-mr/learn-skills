"""API Toolkit — reference solution."""

# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   dns_cache.py           A DNS cache with TTLs
#   pagination.py          Cursor pagination
#   http_caching.py        HTTP caching: Cache-Control freshness, ETags
#   routing.py             A path router
#   idempotency.py         Idempotency keys

from dns_cache import DnsCache
from pagination import encode_cursor, decode_cursor, paginate
from http_caching import _directives, is_fresh, _strip_weak, etag_matches
from routing import _segments, Router
from idempotency import IdempotencyConflict, IdempotencyStore

__all__ = [
    "DnsCache",
    "encode_cursor",
    "decode_cursor",
    "paginate",
    "_directives",
    "is_fresh",
    "_strip_weak",
    "etag_matches",
    "_segments",
    "Router",
    "IdempotencyConflict",
    "IdempotencyStore",
]
