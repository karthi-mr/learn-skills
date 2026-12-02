// Reference solution — Module 4: Data Shaping Helpers

export function pick(obj, keys) {
  return Object.fromEntries(keys.filter((k) => Object.hasOwn(obj, k)).map((k) => [k, obj[k]]));
}

export function omit(obj, keys) {
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !keys.includes(k)));
}

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function deepMerge(defaults, override) {
  const out = { ...defaults };
  for (const [key, value] of Object.entries(override)) {
    out[key] = isPlainObject(value) && isPlainObject(defaults[key]) ? deepMerge(defaults[key], value) : value;
  }
  return out;
}

export function parseJson(text, fallback = null) {
  try {
    return JSON.parse(text, (key, value) =>
      key.endsWith("At") && typeof value === "string" && !Number.isNaN(Date.parse(value)) ? new Date(value) : value
    );
  } catch {
    return fallback;
  }
}

export function groupBy(items, keyFn) {
  const groups = new Map();
  for (const item of items) {
    const key = keyFn(item);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  return groups;
}

export function uniqueBy(items, keyFn) {
  const seen = new Set();
  return items.filter((item) => {
    const key = keyFn(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
