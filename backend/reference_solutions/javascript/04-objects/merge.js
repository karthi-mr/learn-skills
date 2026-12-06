// Deep merging plain objects.

const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

export function deepMerge(defaults, override) {
  const out = { ...defaults };
  for (const [key, value] of Object.entries(override)) {
    out[key] = isPlainObject(value) && isPlainObject(defaults[key]) ? deepMerge(defaults[key], value) : value;
  }
  return out;
}
