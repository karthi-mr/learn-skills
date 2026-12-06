// Memoising.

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
