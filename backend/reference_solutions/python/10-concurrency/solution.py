import asyncio
import queue
import threading
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor


def parallel_map(func, items: list, workers: int = 8) -> list:
    with ThreadPoolExecutor(max_workers=workers) as pool:
        return list(pool.map(func, items))


class ThreadSafeCounter:
    def __init__(self):
        self.value = 0
        self._lock = threading.Lock()

    def increment(self, n: int = 1) -> None:
        with self._lock:
            self.value += n


def process_queue(items: list, func, workers: int = 3) -> list:
    tasks: queue.Queue = queue.Queue()
    results = [None] * len(items)

    def worker():
        while True:
            job = tasks.get()
            if job is None:
                tasks.task_done()
                return
            index, item = job
            results[index] = func(item)
            tasks.task_done()

    threads = [threading.Thread(target=worker) for _ in range(workers)]
    for t in threads:
        t.start()
    for job in enumerate(items):
        tasks.put(job)
    for _ in threads:
        tasks.put(None)
    tasks.join()
    for t in threads:
        t.join()
    return results


def count_primes_below(limit: int) -> int:
    count = 0
    for n in range(2, limit):
        d = 2
        while d * d <= n:
            if n % d == 0:
                break
            d += 1
        else:
            count += 1
    return count


def count_primes_parallel(limits: list[int]) -> list[int]:
    with ProcessPoolExecutor() as pool:
        return list(pool.map(count_primes_below, limits))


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


def find_duplicates(items: list) -> list:
    seen, reported, out = set(), set(), []
    for x in items:
        if x in seen and x not in reported:
            reported.add(x)
            out.append(x)
        seen.add(x)
    return out
