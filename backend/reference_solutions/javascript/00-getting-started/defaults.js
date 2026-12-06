// Defaults and optional chaining.

export function withDefault(value, fallback) {
  return value ?? fallback;
}

export function cityOf(user) {
  return user?.address?.city ?? "Unknown";
}
