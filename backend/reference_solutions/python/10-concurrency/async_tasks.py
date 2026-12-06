"""asyncio: fetching concurrently, timeouts."""

import asyncio


async def fetch_all(urls: list[str], fetch, max_concurrency: int = 5) -> dict[str, str]:
    sem = asyncio.Semaphore(max_concurrency)

    async def one(url):
        async with sem:
            try:
                return url, await fetch(url)
            except Exception as exc:  # noqa: BLE001
                return url, f"error: {exc}"

    return dict(await asyncio.gather(*(one(u) for u in urls)))


async def with_timeout(coro, seconds: float, default=None):
    try:
        return await asyncio.wait_for(coro, seconds)
    except (asyncio.TimeoutError, TimeoutError):
        return default
