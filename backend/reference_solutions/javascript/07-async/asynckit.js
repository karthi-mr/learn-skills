// Reference solution — Module 7: Async Toolkit

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class TimeoutError extends Error {
  constructor(ms) {
    super(`Timed out after ${ms} ms`);
    this.name = "TimeoutError";
    this.ms = ms;
  }
}

export function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

export async function retry(fn, { retries = 3, base = 10, shouldRetry = () => true } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err;
      await sleep(base * 2 ** attempt);
    }
  }
}

export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  const workers = Array.from({ length: Math.min(limit, items.length) }, worker);
  await Promise.all(workers);
  return results;
}

export async function settleAll(tasks) {
  const outcomes = await Promise.allSettled(tasks.map((task) => task()));
  const fulfilled = [];
  const rejected = [];
  outcomes.forEach((o, index) => {
    if (o.status === "fulfilled") fulfilled.push(o.value);
    else rejected.push({ index, message: o.reason?.message ?? String(o.reason) });
  });
  return { fulfilled, rejected };
}
