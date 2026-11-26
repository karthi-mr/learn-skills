// Phase 0 — JavaScript Toolkit for React (reference solution)

export function formatCurrency(amount, currency = 'USD', locale = 'en-US') {
  return new Intl.NumberFormat(locale, { style: 'currency', currency }).format(amount);
}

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

export function debounce(fn, ms) {
  let timer = null;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      fn(...args);
    }, ms);
  };
  debounced.cancel = () => {
    clearTimeout(timer);
    timer = null;
  };
  return debounced;
}

export function classNames(...args) {
  const out = [];
  for (const arg of args) {
    if (!arg) continue;
    if (typeof arg === 'string' || typeof arg === 'number') out.push(String(arg));
    else if (Array.isArray(arg)) {
      const inner = classNames(...arg);
      if (inner) out.push(inner);
    } else if (typeof arg === 'object') {
      for (const [name, on] of Object.entries(arg)) if (on) out.push(name);
    }
  }
  return out.join(' ');
}

export function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => k in obj).map((k) => [k, obj[k]]));
}

export function omit(obj, keys) {
  const drop = new Set(keys);
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !drop.has(k)));
}

export class HttpError extends Error {
  constructor(status, message = `HTTP ${status}`) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export async function fetchJSON(url, { timeoutMs = 8000, ...init } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) throw new HttpError(res.status);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function retry(fn, { retries = 3, delayMs = 0 } = {}) {
  let lastError;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn(attempt);
    } catch (err) {
      lastError = err;
      if (attempt < retries && delayMs > 0) await sleep(delayMs);
    }
  }
  throw lastError;
}
