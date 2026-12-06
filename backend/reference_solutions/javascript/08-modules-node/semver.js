// Semantic versions.

const parseVersion = (v) => v.split(".").map(Number);

const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

export function satisfies(version, range) {
  const v = parseVersion(version);
  const op = range[0] === "^" || range[0] === "~" ? range[0] : "";
  const r = parseVersion(op ? range.slice(1) : range);
  if (!op) return compare(v, r) === 0;
  if (compare(v, r) < 0) return false;
  if (op === "~" || r[0] === 0) return v[0] === r[0] && v[1] === r[1];
  return v[0] === r[0];
}
