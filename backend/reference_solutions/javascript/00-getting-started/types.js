// Looking at values: their type, whether they're falsy.

export function describeType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function isFalsy(value) {
  return !value;
}
