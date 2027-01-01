"""Threads: a parallel map, a thread-safe counter, a worker queue; also finding repeated values."""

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


def find_duplicates(items: list) -> list:
    seen, reported, out = set(), set(), []
    for x in items:
        if x in seen and x not in reported:
            reported.add(x)
            out.append(x)
        seen.add(x)
    return out
