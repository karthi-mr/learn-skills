# Snip — URL shortener design

## Requirements
Functional: create short links for http(s) URLs with an API key, optional custom aliases and expiry (TTL);
redirect visitors from `/{code}` to the original URL; owners see click statistics. Non-functional: redirects are
the hot path — p99 under 50 ms and 99.95% availability; created links must never be lost; codes should not be
trivially enumerable; per-key rate limits protect the service from abuse. Out of scope: custom domains, a web UI.

## Capacity estimates
Assume 100M new links per month ≈ 40 writes/s on average (≈ 120 writes/s at a 3× peak) and 10B redirects per
month ≈ 4,000 QPS on average (≈ 12,000 QPS at peak) — a 100:1 read/write ratio. Each link is ~500 bytes, so
5 years ≈ 6B links ≈ 3 TB, or ~9 TB with 3 replicas. Caching the hottest 20% (1.2B links) needs ≈ 600 GB of
RAM: about 13 Redis nodes of 64 GB at 75% fill, before replicas. Click events at 12,000/s are
aggregated in a stream, not written row by row.

## API
`POST /api/links` (X-API-Key) `{url, alias?, ttl_seconds?}` → 201 `{code, short_url, url, expires_at}`; the same
key and URL returns 200 with the existing code (idempotent); alias conflicts → 409; > 10 creations/min/key → 429.
`GET /{code}` → 302 Location, 404 unknown, 410 expired. `GET /api/links/{code}/stats` → owner only.

## Data model
`links(code PK, url, owner_key, created_at, expires_at)` stored in a key-value store (or sharded SQL) keyed and
partitioned by `code`. `owner_url_index(owner_key, url) → code` for idempotent creation. Clicks are events
`(code, ts)` in Kafka, aggregated into `link_stats(code, clicks)` every few seconds.

## High-level design
Visitors hit a CDN/edge which can cache popular redirects for seconds; misses go to stateless redirect servers
that check an in-memory LRU, then Redis (read-through), then the links store. The create API sits behind the API
gateway's per-key rate limiter, takes IDs from a leased range (each server leases 1M IDs from a coordinator) and
base62-encodes them after a reversible scramble so codes are not sequential. Each redirect publishes a click event.

## Scaling & bottlenecks
Redirect servers scale horizontally; the store is partitioned by code with consistent hashing so adding nodes
moves ~1/N of keys. Hot links (viral posts) are absorbed by edge caching plus local LRUs, avoiding a Redis hot
key. ID-range leasing removes the global counter hotspot. If Redis fails, a circuit breaker sends reads straight
to the store and latency degrades instead of erroring. Rate limits and URL scanning block abuse.

## Trade-offs & alternatives considered
302 vs 301: 301 lets browsers cache redirects (less load) but hides repeat clicks, so we choose 302 for
analytics. Counter ranges vs hashing the URL: hashing gives the same code for the same URL but needs collision
handling; counters never collide and stay short. Key-value store vs SQL: we need only primary-key lookups at
high QPS, so a key-value store wins, with SQL as a fine alternative at lower scale. Synchronous click counting
vs events: per-click row updates would hot-spot popular links, so we aggregate events instead.
