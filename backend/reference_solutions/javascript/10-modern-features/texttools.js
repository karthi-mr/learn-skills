// Reference solution — Module 10: Text & Data Tools

export function* range(start, end, step = 1) {
  if (end === undefined) [start, end] = [0, start];
  if (step > 0) for (let i = start; i < end; i += step) yield i;
  else if (step < 0) for (let i = start; i > end; i += step) yield i;
}

export function* chunk(iterable, size) {
  let batch = [];
  for (const item of iterable) {
    batch.push(item);
    if (batch.length === size) {
      yield batch;
      batch = [];
    }
  }
  if (batch.length) yield batch;
}

const LOG_LINE = /^(?<time>\S+) (?<level>DEBUG|INFO|WARN|ERROR) \[(?<service>[\w-]+)\] (?<message>.+)$/;

export function parseLogLine(line) {
  const match = LOG_LINE.exec(line);
  return match ? { ...match.groups } : null;
}

export function extractHashtags(text) {
  const tags = [...text.matchAll(/#([\p{L}\p{N}_]+)/gu)].map((m) => m[1].toLowerCase());
  return [...new Set(tags)];
}

export function formatMoney(amount, currency, locale = "en-US") {
  return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amount);
}

const RTF = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const UNITS = [
  ["year", 365 * 86400],
  ["month", 30 * 86400],
  ["week", 7 * 86400],
  ["day", 86400],
  ["hour", 3600],
  ["minute", 60],
  ["second", 1],
];

export function timeAgo(timestamp, now = Date.now()) {
  const seconds = (timestamp - now) / 1000;
  for (const [unit, size] of UNITS) {
    if (Math.abs(seconds) >= size || unit === "second") return RTF.format(Math.round(seconds / size), unit);
  }
}

export function strictObject(target, schema) {
  return new Proxy(target, {
    set(obj, key, value) {
      const check = schema[key];
      if (!check) throw new TypeError(`Unknown field "${String(key)}"`);
      if (!check(value)) throw new TypeError(`Invalid value for "${String(key)}"`);
      return Reflect.set(obj, key, value);
    },
  });
}
