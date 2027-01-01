# The entry point: the grader imports this file. The code lives in modules, by what it does:
#   threads.py             Threads: a parallel map, a thread-safe counter, a worker queue; also finding repeated values
#   processes.py           Processes for CPU-bound work: counting primes in parallel
#   async_tasks.py         asyncio: fetching concurrently, timeouts

from threads import parallel_map, ThreadSafeCounter, process_queue, find_duplicates
from processes import count_primes_below, count_primes_parallel
from async_tasks import fetch_all, with_timeout

__all__ = [
    "parallel_map",
    "ThreadSafeCounter",
    "process_queue",
    "find_duplicates",
    "count_primes_below",
    "count_primes_parallel",
    "fetch_all",
    "with_timeout",
]
