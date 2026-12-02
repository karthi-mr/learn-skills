// Reference solution — Module 0: Unit Converter & Value Helpers

export function celsiusToFahrenheit(c) {
  return Math.round((c * 9 / 5 + 32) * 10) / 10;
}

export function kmToMiles(km) {
  return Math.round((km / 1.609344) * 100) / 100;
}

export function describeType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  return typeof value;
}

export function withDefault(value, fallback) {
  return value ?? fallback;
}

export function cityOf(user) {
  return user?.address?.city ?? "Unknown";
}

export function isFalsy(value) {
  return !value;
}
