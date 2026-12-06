// Limiting and settling many promises.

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
