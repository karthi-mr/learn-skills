// Reference solution — Module 8: CLI & Config Utilities

export function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--") {
      out._.push(...argv.slice(i + 1));
      break;
    }
    if (arg.startsWith("--")) {
      const body = arg.slice(2);
      const eq = body.indexOf("=");
      if (eq !== -1) {
        out[body.slice(0, eq)] = body.slice(eq + 1);
      } else if (body.startsWith("no-")) {
        out[body.slice(3)] = false;
      } else if (i + 1 < argv.length && !argv[i + 1].startsWith("-")) {
        out[body] = argv[++i];
      } else {
        out[body] = true;
      }
    } else if (arg.startsWith("-") && arg.length > 1) {
      out[arg.slice(1)] = true;
    } else {
      out._.push(arg);
    }
  }
  return out;
}

export function parseEnv(text) {
  const env = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const key = line.slice(0, eq).replace(/^export\s+/, "").trim();
    let value = line.slice(eq + 1).trim();
    const q = value[0];
    if ((q === '"' || q === "'") && value.length >= 2 && value.at(-1) === q) value = value.slice(1, -1);
    env[key] = value;
  }
  return env;
}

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

export function buildUrl(base, segments = [], query = {}) {
  let url = base.replace(/\/+$/, "");
  for (const segment of segments) {
    const clean = segment.replace(/^\/+|\/+$/g, "");
    if (clean) url += "/" + encodeURIComponent(clean);
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) params.append(key, String(value));
  }
  const qs = params.toString();
  return qs ? `${url}?${qs}` : url;
}

export function createEmitter() {
  const listeners = new Map();
  const off = (event, fn) => {
    const list = listeners.get(event);
    if (!list) return;
    const i = list.findIndex((l) => l.fn === fn || l.original === fn);
    if (i !== -1) list.splice(i, 1);
  };
  const on = (event, fn) => {
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push({ fn });
    return () => off(event, fn);
  };
  const once = (event, fn) => {
    const wrapper = (...args) => {
      off(event, wrapper);
      fn(...args);
    };
    if (!listeners.has(event)) listeners.set(event, []);
    listeners.get(event).push({ fn: wrapper, original: fn });
    return () => off(event, wrapper);
  };
  const emit = (event, ...args) => {
    const list = [...(listeners.get(event) ?? [])];
    for (const l of list) l.fn(...args);
    return list.length;
  };
  return { on, off, once, emit };
}
