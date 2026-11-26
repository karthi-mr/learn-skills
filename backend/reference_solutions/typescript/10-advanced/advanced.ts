// advanced.ts — reference solution.

export async function mapLimit<T, R>(items: readonly T[], limit: number, fn: (item: T, index: number) => Promise<R>): Promise<R[]> {
  if (limit < 1) throw new RangeError("limit must be >= 1");
  const results: R[] = new Array<R>(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index] as T, index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return results;
}

export type Page<T> = { items: readonly T[]; next: string | null };

export async function* paginate<T>(fetchPage: (cursor: string | null) => Promise<Page<T>>): AsyncGenerator<T, void, undefined> {
  let cursor: string | null = null;
  do {
    const page: Page<T> = await fetchPage(cursor);
    yield* page.items;
    cursor = page.next;
  } while (cursor !== null);
}

export function partitionSettled<T>(results: readonly PromiseSettledResult<T>[]): { fulfilled: T[]; rejected: unknown[] } {
  const fulfilled: T[] = [];
  const rejected: unknown[] = [];
  for (const r of results) {
    if (r.status === "fulfilled") fulfilled.push(r.value);
    else rejected.push(r.reason);
  }
  return { fulfilled, rejected };
}

export function memoize<This extends object, Args extends unknown[], R>(
  target: (this: This, ...args: Args) => R,
  _context: ClassMethodDecoratorContext<This, (this: This, ...args: Args) => R>,
): (this: This, ...args: Args) => R {
  const caches = new WeakMap<This, Map<string, R>>();
  return function (this: This, ...args: Args): R {
    let cache = caches.get(this);
    if (!cache) {
      cache = new Map();
      caches.set(this, cache);
    }
    const key = JSON.stringify(args);
    if (cache.has(key)) return cache.get(key) as R;
    const value = target.call(this, ...args);
    cache.set(key, value);
    return value;
  };
}

export class Pipeline<In, Out> {
  private constructor(private readonly steps: ReadonlyArray<(value: unknown) => unknown>) {}

  static start<T>(): Pipeline<T, T> {
    return new Pipeline<T, T>([]);
  }

  pipe<Next>(fn: (value: Out) => Next): Pipeline<In, Next> {
    return new Pipeline<In, Next>([...this.steps, fn as (value: unknown) => unknown]);
  }

  run(input: In): Out {
    return this.steps.reduce<unknown>((acc, step) => step(acc), input) as Out;
  }
}

export function typedKeys<T extends object>(obj: T): (keyof T)[] {
  return Object.keys(obj) as (keyof T)[];
}

export function typedEntries<T extends object>(obj: T): Array<[keyof T, T[keyof T]]> {
  return Object.entries(obj) as Array<[keyof T, T[keyof T]]>;
}
