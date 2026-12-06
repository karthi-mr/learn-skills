// Collection helpers.

export function groupBy(items, key) {
  const getKey = typeof key === 'function' ? key : (item) => item[key];
  return items.reduce((groups, item) => {
    const k = getKey(item);
    (groups[k] ??= []).push(item);
    return groups;
  }, {});
}

export function uniqueBy(items, key) {
  const seen = new Set();
  return items.filter((item) => {
    if (seen.has(item[key])) return false;
    seen.add(item[key]);
    return true;
  });
}

export function sortBy(items, key, direction = 'asc') {
  const sign = direction === 'desc' ? -1 : 1;
  return [...items].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (typeof x === 'string' && typeof y === 'string') return sign * x.localeCompare(y, undefined, { sensitivity: 'base' });
    return sign * (x < y ? -1 : x > y ? 1 : 0);
  });
}

export function updateIn(obj, path, updater) {
  if (path.length === 0) return updater(obj);
  const [head, ...rest] = path;
  const current = obj ?? (typeof head === 'number' ? [] : {});
  const child = updateIn(current[head], rest, updater);
  if (Array.isArray(current)) return current.map((item, i) => (i === head ? child : item));
  return { ...current, [head]: child };
}

export function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

export function omit(obj, keys) {
  const drop = new Set(keys);
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !drop.has(k)));
}
