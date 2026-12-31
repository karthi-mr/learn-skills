// Hidden Vitest suites in two processes (see service.run_vitest): the learner's code serves an RPC proxy, and the
// tests run where it can't reach them. The JavaScript counterpart of unit_rpc.py.
//
// * The learner side (`node js_rpc.mjs serve <socket> <root>`) runs in the sandbox as the run's own user. It listens
//   on a Unix socket in the run folder; each test file's worker connects once (a session) and asks for the learner's
//   modules, which are bundled with esbuild into a fresh copy per session (so test files don't share state) and used
//   on the tests' behalf: a call, `new`, a property, `in`, the keys…
// * The checker is Vitest itself, run as a second sandbox user: `@submission/<file>` resolves to a stub module that
//   imports the file through this proxy (`session().import(…)`), and Vitest's main process, which writes the sealed
//   results, never runs the learner's code.
//
// Plain values (numbers, strings, arrays, plain objects, Maps, Sets, Dates, RegExps, typed arrays) are copied, so
// `toEqual` / `toBe` on them are decided by the checker. Everything else (the learner's functions, classes and their
// instances, generators) stays in the learner's process and is used through a JavaScript Proxy. The learner's errors
// are thrown in the checker as errors of the same built-in type and message; `toThrow(TheirClass)` asks the learner's
// process (`instanceof`). Promises settle on both sides. Arrays, plain objects, Maps and Sets passed as arguments come
// back changed, as in one process (`sortInPlace(xs)`), and a returned argument is the caller's own object again.
//
// The checker's objects a test hands over (callbacks, vi.fn() mocks, objects with methods) can only be used: called,
// and their properties read (a function's only `name`, `length`, `call`, `apply` and `bind`; never `constructor`,
// `prototype` or `__proto__`). Plain objects of data are copied; objects with methods, getters or setters, and
// Proxy objects, stay on their side.
// A learner's object never answers `asymmetricMatch` (which would let it "equal" anything in `toEqual`).
//
// Each use is a round trip (tens of microseconds), the main thread waiting with Atomics.wait while a worker thread
// owns the socket, so the tests' code stays synchronous. Not supported through the proxy (such suites run in one
// process, see service.vitest_isolation): rendering (React Testing Library, jsdom), fake timers, globals stubbed for
// the learner's code (vi.stubGlobal, fetch mocks), vi.spyOn / vi.mock on the learner's modules.
//
// This file imports nothing from the platform; it is copied into the run folder.

import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { types } from 'node:util';
import { MessageChannel, Worker, isMainThread, receiveMessageOnPort, workerData } from 'node:worker_threads';

const HERE = fileURLToPath(import.meta.url);
const MAX_MESSAGE = 256 * 1024 * 1024;
const MAX_DEPTH = 200;
export const TIMEOUT = 'timeout';
export const EXITED = 'exited';

// ------------------------------------------------------------------------------------------------ the socket thread

function ioThread({ port, flag, mode, socketPath }) {
  const sockets = new Map();
  let next = 1;
  const signal = () => { Atomics.add(flag, 0, 1); Atomics.notify(flag, 0); };
  const attach = (sock, s) => {
    sockets.set(s, sock);
    let chunks = [];
    let have = 0;
    sock.on('data', (chunk) => {
      chunks.push(chunk);
      have += chunk.length;
      let buf = null;
      while (have >= 4) {
        buf = buf || Buffer.concat(chunks);
        const n = buf.readUInt32BE(0);
        if (n > MAX_MESSAGE) { sock.destroy(); return; }
        if (buf.length < 4 + n) break;
        let msg;
        try { msg = JSON.parse(buf.subarray(4, 4 + n).toString('utf8')); } catch { sock.destroy(); return; }
        buf = buf.subarray(4 + n);
        have = buf.length;
        port.postMessage({ s, msg });
        signal();
      }
      if (buf) chunks = [buf];
    });
    sock.on('close', () => { sockets.delete(s); port.postMessage({ s, closed: true }); signal(); });
    sock.on('error', () => {});
  };
  port.on('message', ({ s, text }) => {
    const sock = sockets.get(s);
    if (!sock) return;
    const body = Buffer.from(text, 'utf8');
    const head = Buffer.alloc(4);
    head.writeUInt32BE(body.length);
    sock.write(Buffer.concat([head, body]));
  });
  if (mode === 'listen') {
    const server = net.createServer((sock) => attach(sock, next++));
    server.listen(socketPath, () => {
      fs.chmodSync(socketPath, 0o777);
      port.postMessage({ ready: true });
      signal();
    });
  } else {
    const sock = net.connect(socketPath, () => { port.postMessage({ ready: true }); signal(); });
    sock.on('error', () => { port.postMessage({ s: 1, closed: true }); signal(); });
    attach(sock, 1);
  }
}

if (!isMainThread && workerData && workerData.sfIo) ioThread(workerData);

// ------------------------------------------------------------------------------------------------ errors

export class LearnerStopped extends Error {
  constructor(reason) {
    super({
      [TIMEOUT]: 'your code took too long (infinite loop or very slow algorithm?), so it was stopped',
      [EXITED]: "your code's process stopped (does it call process.exit, or crash?)",
    }[reason] || `your code's process stopped (${reason})`);
    this.name = 'LearnerStopped';
    this.reason = reason;
  }
}

const BUILTIN_ERRORS = { Error, TypeError, RangeError, SyntaxError, ReferenceError, EvalError, URIError };
if (typeof AggregateError === 'function') BUILTIN_ERRORS.AggregateError = AggregateError;
const TYPED = Object.fromEntries([Int8Array, Uint8Array, Uint8ClampedArray, Int16Array, Uint16Array, Int32Array,
  Uint32Array, Float32Array, Float64Array, BigInt64Array, BigUint64Array].map((C) => [C.name, C]));
const CALL_LIMIT = 10000;        // ms one use of the learner's code may take (Vitest's own limit for a test)
const WELL_KNOWN = new Map(Object.getOwnPropertyNames(Symbol).filter((k) => typeof Symbol[k] === 'symbol')
  .map((k) => [Symbol[k], k]));

// the checker's objects learner code may not get hold of: they reach the rest of the process
const AsyncFunction = (async () => {}).constructor;
const GeneratorFunction = (function* () {}).constructor;
const AsyncGeneratorFunction = (async function* () {}).constructor;
const UNSAFE = new Set([Function, AsyncFunction, GeneratorFunction, AsyncGeneratorFunction, eval, globalThis,
  typeof process === 'object' ? process : null, Reflect, Proxy, Object, Atomics, WebAssembly].filter(Boolean));
const DENY_KEYS = new Set(['constructor', 'prototype', '__proto__', 'caller', 'callee', 'arguments',
  '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
const FUNCTION_KEYS = new Set(['name', 'length', 'call', 'apply', 'bind']);   // all of a test's function they may use
// keys the checker never asks a learner's object for: they'd let it decide the test (an asymmetric matcher
// "equals" anything), or they're probes the test runner makes on every value
const NOT_ASKED = new Set(['asymmetricMatch', '$$typeof', 'then', 'nodeType', '@@__IMMUTABLE_ITERABLE__@@',
  '@@__IMMUTABLE_RECORD__@@', '_isMockFunction', 'mock', '__esModule']);
const GUARD_OPS = new Set(['get', 'has', 'keys', 'desc', 'call']);

// ------------------------------------------------------------------------------------------------ the codec

const isPlainObject = (x) => {
  const proto = Object.getPrototypeOf(x);
  return proto === Object.prototype || proto === null;
};
// a plain object of data (no methods, getters or setters): copied; one with behaviour stays where it is
const isDataObject = (x) => {
  if (types.isProxy(x) || !isPlainObject(x)) return false;
  for (const d of Object.values(Object.getOwnPropertyDescriptors(x))) {
    if (d.get || d.set || typeof d.value === 'function') return false;
  }
  return true;
};
const container = (x) => !types.isProxy(x) && ((Array.isArray(x) && Object.getPrototypeOf(x) === Array.prototype)
  || types.isMap(x) || types.isSet(x) || isDataObject(x));

class Ctx {
  constructor(peer, s, args = null, home = null, dry = false) {
    this.peer = peer;
    this.s = s;
    this.shared = [];          // containers numbered in this message
    this.seen = new Map();     // container → its number (encoding)
    this.table = new Map();    // number → container (decoding)
    this.args = args || [];    // the request's containers, for "A" in its reply
    this.home = home || new Map();
    this.dry = dry;            // only fingerprinting
  }

  enc(x, depth = 0) {
    if (depth > MAX_DEPTH) throw new RangeError('the value is nested too deeply to pass between the tests and your code');
    switch (typeof x) {
      case 'string': case 'boolean': return x;
      case 'number': return Number.isFinite(x) && !Object.is(x, -0) ? x : { n: Object.is(x, -0) ? '-0' : String(x) };
      case 'undefined': return { u: 1 };
      case 'bigint': return { bi: x.toString() };
      case 'symbol': {
        const key = Symbol.keyFor(x);
        if (key !== undefined) return { sf: key };
        return { sy: WELL_KNOWN.get(x) || null, d: x.description ?? null };
      }
      case 'function': case 'object': break;
      default: throw new TypeError(`can't pass a ${typeof x}`);
    }
    if (x === null) return null;
    const own = this.peer.homeId(x, this.s);
    if (own !== undefined) return { h: own };
    if (this.peer.proxyIds.has(x)) throw new TypeError("an object of another test file can't be passed here");
    if (typeof x === 'function') return this.ref(x, 'f');
    if (container(x)) {
      const n = this.home.get(x);
      if (n !== undefined) return { A: n };
      const m = this.seen.get(x);
      if (m !== undefined) return { M: m };
      const num = this.shared.length;
      this.seen.set(x, num);
      this.shared.push(x);
      const out = this.contents(x, depth);
      out.m = num;
      return out;
    }
    if (x instanceof Date) return { dt: x.getTime() };
    if (x instanceof RegExp) return { re: [x.source, x.flags] };
    if (ArrayBuffer.isView(x) && !(x instanceof DataView)) {
      return { ta: [x.constructor.name, Buffer.from(x.buffer, x.byteOffset, x.byteLength).toString('base64')] };
    }
    if (x instanceof ArrayBuffer) return { ab: Buffer.from(x).toString('base64') };
    if (x instanceof Error) return { E: this.error(x) };
    if (x instanceof Promise) return { pr: this.peer.promise(x, this.s) };
    return this.ref(x, 'x');
  }

  contents(x, depth) {
    if (Array.isArray(x)) {
      const out = new Array(x.length);
      for (let i = 0; i < x.length; i++) out[i] = this.enc(x[i], depth + 1);
      return { a: out };
    }
    if (x instanceof Map) return { mp: [...x].map(([k, v]) => [this.enc(k, depth + 1), this.enc(v, depth + 1)]) };
    if (x instanceof Set) return { st: [...x].map((v) => this.enc(v, depth + 1)) };
    const pairs = [];
    for (const k of Object.keys(x)) pairs.push([k, this.enc(x[k], depth + 1)]);
    return Object.getPrototypeOf(x) === null ? { ob: pairs, nul: 1 } : { ob: pairs };
  }

  ref(x, kind) {
    if (this.dry) return { o: -1 };
    if (this.peer.guard && (UNSAFE.has(x) || Object.prototype.toString.call(x) === '[object Module]')) {
      throw new TypeError("this value can't be passed to the code under test");
    }
    return { o: this.peer.exportObject(x), k: kind };
  }

  error(e) {
    const ctor = e.constructor;
    const builtin = Object.keys(BUILTIN_ERRORS).find((k) => BUILTIN_ERRORS[k] === ctor) || null;
    const out = { name: String(e.name), msg: String(e.message), c: builtin };
    const props = [];
    for (const k of Object.keys(e)) {
      if (k === 'message' || k === 'stack') continue;
      try { props.push([k, this.enc(e[k])]); } catch { /* something we can't hand over */ }
    }
    if (props.length) out.p = props;
    if (e.cause !== undefined && !Object.keys(e).includes('cause')) {
      try { out.cause = this.enc(e.cause); } catch { /* ignore */ }
    }
    if (!this.dry) out.r = this.peer.exportObject(e);
    if (this.peer.showStack) out.st = this.peer.showStack(e);
    return out;
  }

  thrown(e) {
    if (e instanceof Error) return { E: this.error(e) };
    try { return { t: this.enc(e) }; } catch { return { E: this.error(new Error(String(e))) }; }
  }

  dec(v) {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) throw new Error('bad value');
    if ('m' in v || 'a' in v || 'ob' in v || 'mp' in v || 'st' in v) {
      const obj = 'a' in v ? [] : 'mp' in v ? new Map() : 'st' in v ? new Set() : (v.nul ? Object.create(null) : {});
      if (v.m !== undefined) this.table.set(v.m, obj);
      this.fill(obj, v);
      return obj;
    }
    if ('M' in v) return this.table.get(v.M);
    if ('A' in v) return this.args[v.A];
    if ('u' in v) return undefined;
    if ('n' in v) return v.n === '-0' ? -0 : Number(v.n);
    if ('bi' in v) return BigInt(v.bi);
    if ('sf' in v) return Symbol.for(String(v.sf));
    if ('sy' in v) return v.sy && Symbol[v.sy] && typeof Symbol[v.sy] === 'symbol' ? Symbol[v.sy] : Symbol(v.d ?? undefined);
    if ('o' in v) return this.peer.proxy(v.o, v.k, this.s);
    if ('h' in v) return this.peer.localObject(v.h);
    if ('dt' in v) return new Date(v.dt);
    if ('re' in v) return new RegExp(String(v.re[0]), String(v.re[1]));
    if ('ta' in v) {
      const bytes = Buffer.from(String(v.ta[1]), 'base64');
      if (v.ta[0] === 'Buffer') return Buffer.from(bytes);
      const Ctor = TYPED[v.ta[0]];
      if (!Ctor) throw new Error('bad typed array');
      const buf = new ArrayBuffer(bytes.length);
      new Uint8Array(buf).set(bytes);
      return new Ctor(buf);
    }
    if ('ab' in v) {
      const bytes = Buffer.from(String(v.ab), 'base64');
      const buf = new ArrayBuffer(bytes.length);
      new Uint8Array(buf).set(bytes);
      return buf;
    }
    if ('E' in v) return this.peer.decodeError(this, v.E);
    if ('t' in v) return this.dec(v.t);
    if ('pr' in v) return this.peer.remotePromise(v.pr, this.s);
    throw new Error('unknown value');
  }

  fill(obj, v) {
    if ('a' in v) { for (const x of v.a) obj.push(this.dec(x)); return; }
    if ('mp' in v) { for (const [k, x] of v.mp) obj.set(this.dec(k), this.dec(x)); return; }
    if ('st' in v) { for (const x of v.st) obj.add(this.dec(x)); return; }
    for (const [k, x] of v.ob) {
      const value = this.dec(x);
      // a learner's object never decides an equality for the checker (Vitest calls asymmetricMatch of either side)
      if (this.peer.side === 't' && k === 'asymmetricMatch') continue;
      Object.defineProperty(obj, String(k), { value, writable: true, enumerable: true, configurable: true });
    }
  }

  // the in-place changes of a call's argument containers
  fingerprints() {
    if (!this.table.size) return null;
    const home = new Map([...this.table].map(([n, c]) => [c, n]));
    const out = new Map();
    for (const [n, c] of this.table) out.set(n, this.snapshot(c, home));
    return out;
  }

  snapshot(c, home) {
    const probe = new Ctx(this.peer, this.s, null, home, true);
    try { return JSON.stringify(probe.contents(c, 0)); } catch { return null; }
  }

  changes(before) {
    const home = new Map([...this.table].map(([n, c]) => [c, n]));
    const out = {};
    let any = false;
    for (const [n, c] of this.table) {
      if (this.snapshot(c, home) !== before.get(n)) {
        try { out[n] = this.contents(c, 0); any = true; } catch { /* changed into something we can't hand over */ }
      }
    }
    return any ? out : null;
  }

  apply(changes) {
    if (!changes) return;
    for (const [key, v] of Object.entries(changes)) {
      const old = this.args[Number(key)];
      if (old === undefined) continue;
      const tmp = 'a' in v ? [] : 'mp' in v ? new Map() : 'st' in v ? new Set() : {};
      this.fill(tmp, v);
      if (Array.isArray(old) && Array.isArray(tmp)) { old.length = 0; old.push(...tmp); }
      else if (old instanceof Map && tmp instanceof Map) { old.clear(); for (const [k, x] of tmp) old.set(k, x); }
      else if (old instanceof Set && tmp instanceof Set) { old.clear(); for (const x of tmp) old.add(x); }
      else if (isPlainObject(old) && isPlainObject(tmp)) {
        for (const k of Object.keys(old)) delete old[k];
        Object.assign(old, tmp);
      }
    }
  }
}

// ------------------------------------------------------------------------------------------------ the connection

const OPS = {
  get: (o, k) => o[k],
  set: (o, k, v) => { o[k] = v; return true; },
  has: (o, k) => k in o,
  delete: (o, k) => delete o[k],
  keys: (o) => Reflect.ownKeys(o).filter((k) => typeof k === 'string'),
  desc: (o, k) => {
    const d = Reflect.getOwnPropertyDescriptor(o, k);
    if (!d) return null;
    return { e: !!d.enumerable, v: 'value' in d ? d.value : (d.get ? d.get.call(o) : undefined) };
  },
  call: (f, self, ...args) => Reflect.apply(f, self, args),
  new: (C, ...args) => Reflect.construct(C, args),
  instanceof: (x, C) => x instanceof C,
  typeof: (x) => typeof x,
};

class Peer {
  constructor(side, { guard = false, deadline = null } = {}) {
    this.side = side;              // 't': the checker (a test worker), 'l': the learner's code
    this.guard = guard;
    this.deadline = deadline;      // Date.now() past which the learner's side is given up on
    this.gone = null;
    this.closed = new Set();
    this.showStack = null;
    this.exports = new Map();      // id → [object, times sent]
    this.exportIds = new Map();    // object → id
    this.nextExport = 1;
    this.proxies = new Map();      // "s:id" → WeakRef(proxy)
    this.proxyIds = new WeakMap(); // proxy → {s, id}
    this.errorRefs = new WeakMap(); // decoded error → the proxy of the original
    this.released = new Map();     // s → [[id, count]]
    this.promises = new Map();     // "s:id" → {resolve, reject}
    this.nextId = 1;
    this.nextPromise = 1;
    this.stash = new Map();
    this.registry = new FinalizationRegistry(({ s, id, info }) => {
      const key = `${s}:${id}`;
      const entry = this.proxies.get(key);
      if (entry && entry.info === info) this.proxies.delete(key);
      if (!this.released.has(s)) this.released.set(s, []);
      this.released.get(s).push([id, info.n]);
    });
    this.flag = new Int32Array(new SharedArrayBuffer(4));
    this.port = null;
    this.onRequest = null;
  }

  start(mode, socketPath) {
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    this.worker = new Worker(HERE, { workerData: { sfIo: true, port: port2, flag: this.flag, mode, socketPath },
      transferList: [port2],
      resourceLimits: { codeRangeSizeMb: 64 } });   // the default reserves 512 MB on Intel and AMD: over the sandbox's memory limit
    this.worker.on('error', () => this.stop(EXITED));
    if (this.side === 't') this.worker.unref();
    // wait for the socket synchronously: the stub module that starts a session is evaluated synchronously too
    for (;;) {
      const seen = Atomics.load(this.flag, 0);
      const m = receiveMessageOnPort(this.port);
      if (m) {
        if (m.message.ready) break;
        if (m.message.closed) { this.stop(EXITED); throw new LearnerStopped(EXITED); }
        continue;
      }
      if (this.deadline !== null && Date.now() > this.deadline) { this.stop(TIMEOUT); throw new LearnerStopped(TIMEOUT); }
      Atomics.wait(this.flag, 0, seen, 200);
    }
    this.port.on('message', (raw) => this.take(raw, null, null));
    if (this.side === 't') this.port.unref();
  }

  // -- objects
  exportObject(x) {
    let id = this.exportIds.get(x);
    if (id === undefined) {
      id = this.nextExport++;
      this.exportIds.set(x, id);
      this.exports.set(id, [x, 0]);
    }
    this.exports.get(id)[1] += 1;
    return id;
  }

  localObject(id) {
    const entry = this.exports.get(Number(id));
    if (!entry) throw new Error(`unknown object ${id}`);
    return entry[0];
  }

  homeId(x, s) {
    const info = this.proxyIds.get(x);
    if (info && info.s === s) return info.id;
    const original = this.errorRefs.get(x);        // an error that stands for one of the other side's
    return original ? this.homeId(original, s) : undefined;
  }

  release(list) {
    for (const pair of list) {
      if (!Array.isArray(pair)) continue;
      const entry = this.exports.get(Number(pair[0]));
      if (!entry) continue;
      entry[1] -= Number(pair[1]) || 0;
      if (entry[1] <= 0) { this.exports.delete(Number(pair[0])); this.exportIds.delete(entry[0]); }
    }
  }

  proxy(id, kind, s) {
    const key = `${s}:${id}`;
    const entry = this.proxies.get(key);
    const cached = entry?.ref.deref();
    if (cached) { entry.info.n += 1; return cached; }
    const peer = this;
    const target = kind === 'f' ? (function () {}).bind(null) : {};
    let me;
    const ask = (op, ...args) => peer.request(s, op, [me, ...args]);
    const handler = {
      get(t, key) {
        if (typeof key === 'symbol') {
          if (key === Symbol.hasInstance) {
            return (x) => {
              const ref = peer.errorRefs.get(x);
              return peer.request(s, 'instanceof', [ref || x, me]);
            };
          }
          if (key === Symbol.iterator || key === Symbol.asyncIterator || key === Symbol.toStringTag) return ask('get', key);
          return undefined;
        }
        if (peer.side === 't' && NOT_ASKED.has(key)) return undefined;
        return ask('get', key);
      },
      set(t, key, value) { ask('set', key, value); return true; },
      has(t, key) {
        if (typeof key === 'symbol' && key !== Symbol.iterator && key !== Symbol.asyncIterator) return false;
        if (peer.side === 't' && NOT_ASKED.has(key)) return false;
        return ask('has', key);
      },
      deleteProperty(t, key) { return ask('delete', key); },
      ownKeys(t) {
        const keys = ask('keys');
        const out = Array.isArray(keys) ? keys.filter((k) => typeof k === 'string') : [];
        for (const k of Reflect.ownKeys(t)) {
          if (!Reflect.getOwnPropertyDescriptor(t, k).configurable && !out.includes(k)) out.push(k);
        }
        return out;
      },
      getOwnPropertyDescriptor(t, key) {
        if (typeof key === 'symbol') return undefined;
        const d = ask('desc', key);
        if (!d || typeof d !== 'object') return undefined;
        return { value: d.v, writable: true, enumerable: !!d.e, configurable: true };
      },
      defineProperty(t, key, desc) { ask('set', key, desc.value); return true; },
      getPrototypeOf() { return kind === 'f' ? Function.prototype : Object.prototype; },
      setPrototypeOf() { return false; },
      apply(t, self, args) { return peer.request(s, 'call', [me, self, ...args]); },
      construct(t, args) { return peer.request(s, 'new', [me, ...args]); },
    };
    me = new Proxy(target, handler);
    const info = { n: 1 };
    this.proxyIds.set(me, { s, id });
    this.proxies.set(key, { ref: new WeakRef(me), info });
    this.registry.register(me, { s, id, info });
    return me;
  }

  // -- promises: settled on the side that has them, the other side gets a promise of its own
  promise(p, s) {
    const id = this.nextPromise++;
    const settle = (ok, value) => {
      if (this.gone || this.closed.has(s)) return;
      const ctx = new Ctx(this, s);
      let msg;
      try { msg = { k: 'settle', pr: id, ok, v: ok ? ctx.enc(value) : ctx.thrown(value) }; } catch (exc) {
        msg = { k: 'settle', pr: id, ok: false, v: new Ctx(this, s).thrown(exc) };
      }
      try { this.send(s, msg); } catch { /* gone */ }
    };
    p.then((v) => settle(true, v), (e) => settle(false, e));
    return id;
  }

  remotePromise(id, s) {
    const p = new Promise((resolve, reject) => { this.promises.set(`${s}:${id}`, { resolve, reject }); });
    this.keepAlive();
    return p;
  }

  keepAlive() {                    // the test worker waits for the learner's promises, and for nothing else of ours
    if (this.side !== 't' || !this.port) return;
    if (this.promises.size) { this.port.ref(); this.worker.ref(); } else { this.port.unref(); this.worker.unref(); }
  }

  settle(s, msg) {
    const key = `${s}:${msg.pr}`;
    const waiting = this.promises.get(key);
    if (!waiting) return;
    this.promises.delete(key);
    this.keepAlive();
    const ctx = new Ctx(this, s);
    try {
      if (msg.ok) waiting.resolve(ctx.dec(msg.v));
      else waiting.reject(ctx.dec(msg.v));
    } catch (exc) { waiting.reject(exc); }
  }

  decodeError(ctx, spec) {
    const Ctor = (spec.c && BUILTIN_ERRORS[spec.c]) || Error;
    const e = new Ctor(String(spec.msg ?? ''));
    if (!spec.c || e.name !== spec.name) {
      Object.defineProperty(e, 'name', { value: String(spec.name ?? 'Error'), writable: true, configurable: true });
    }
    for (const [k, v] of spec.p || []) {
      try { e[String(k)] = ctx.dec(v); } catch { /* ignore */ }
    }
    if (spec.cause !== undefined) {
      try { Object.defineProperty(e, 'cause', { value: ctx.dec(spec.cause), writable: true, configurable: true }); } catch { /* ignore */ }
    }
    if (typeof spec.r === 'number') this.errorRefs.set(e, this.proxy(spec.r, 'x', ctx.s));
    e.stack = `${e.name}: ${e.message}${typeof spec.st === 'string' && spec.st ? `\n${spec.st}` : ''}`;
    return e;
  }

  // -- messages
  send(s, msg) {
    const rel = this.released.get(s);
    if (rel && rel.length) { msg.rel = rel.splice(0); }
    const text = JSON.stringify(msg);
    if (text.length > MAX_MESSAGE) throw new RangeError('the value is too large to pass between the tests and your code');
    if (this.gone || this.closed.has(s)) throw new LearnerStopped(this.gone || EXITED);
    this.port.postMessage({ s, text });
  }

  request(s, op, args) {
    if (this.gone) throw new LearnerStopped(this.gone);
    if (this.closed.has(s)) throw new LearnerStopped(EXITED);
    const ctx = new Ctx(this, s);
    const id = this.nextId++;
    this.send(s, { k: 'q', id, op, a: args.map((a) => ctx.enc(a)) });
    const reply = this.wait(s, id);
    const rctx = new Ctx(this, s, ctx.shared);
    rctx.apply(reply.sy);
    if (reply.k === 'e') throw rctx.dec(reply.e);
    return rctx.dec(reply.v);
  }

  wait(s, id) {
    const key = `${s}:${id}`;
    const until = this.side === 't' ? Math.min(this.deadline ?? Infinity, Date.now() + CALL_LIMIT) : null;
    for (;;) {
      const seen = Atomics.load(this.flag, 0);
      if (this.stash.has(key)) { const r = this.stash.get(key); this.stash.delete(key); return r; }
      let m;
      let got = false;
      while ((m = receiveMessageOnPort(this.port))) {
        got = true;
        const r = this.take(m.message, s, id);
        if (r) return r;
      }
      if (this.gone) throw new LearnerStopped(this.gone);
      if (this.closed.has(s)) throw new LearnerStopped(EXITED);
      if (got) continue;
      let wait = 1000;
      if (until !== null) {
        wait = until - Date.now();
        if (wait <= 0) { this.stop(TIMEOUT); throw new LearnerStopped(TIMEOUT); }
      }
      Atomics.wait(this.flag, 0, seen, Math.min(wait, 1000));
    }
  }

  take(raw, s, id) {
    if (raw.ready) return null;
    if (raw.closed) {
      this.closed.add(raw.s);
      if (this.side === 't') this.gone = this.gone || EXITED;
      for (const [key, w] of this.promises) {
        if (key.startsWith(`${raw.s}:`)) { w.reject(new LearnerStopped(this.gone || EXITED)); this.promises.delete(key); }
      }
      this.keepAlive();
      return null;
    }
    const msg = raw.msg;
    if (!msg || typeof msg !== 'object') return null;
    if (Array.isArray(msg.rel)) this.release(msg.rel);
    if (msg.k === 'q') { this.serve(raw.s, msg, s !== null); return null; }
    if (msg.k === 'settle') { this.settle(raw.s, msg); return null; }
    if (msg.k === 'r' || msg.k === 'e') {
      if (raw.s === s && msg.id === id) return msg;
      this.stash.set(`${raw.s}:${msg.id}`, msg);
    }
    return null;
  }

  serve(s, msg, inline) {
    const ctx = new Ctx(this, s);
    let before = null;
    const reply = (fields) => {
      const out = { id: msg.id, ...fields };
      if (before) {
        const changes = ctx.changes(before);
        if (changes) out.sy = changes;
      }
      try { this.send(s, out); } catch (exc) {
        if (exc instanceof LearnerStopped) return;
        this.send(s, { k: 'e', id: msg.id, e: new Ctx(this, s).thrown(exc) });
      }
    };
    const rctx = () => new Ctx(this, s, null, new Map([...ctx.table].map(([n, c]) => [c, n])));
    try {
      const op = msg.op;
      if (op === 'import' && this.onRequest) {
        if (inline) throw new Error('a module can only be imported at the top of a test file');
        this.onRequest(s, ...(msg.a || []).map((a) => ctx.dec(a))).then(
          (value) => { try { reply({ k: 'r', v: rctx().enc(value) }); } catch (exc) { reply({ k: 'e', e: rctx().thrown(exc) }); } },
          (exc) => reply({ k: 'e', e: rctx().thrown(exc) }),
        );
        return;
      }
      const fn = Object.prototype.hasOwnProperty.call(OPS, op) ? OPS[op] : null;
      if (!fn || (this.guard && !GUARD_OPS.has(op))) throw new TypeError(`operation ${String(op)} is not available`);
      const args = (msg.a || []).map((a) => ctx.dec(a));
      if (this.guard) this.checkUse(op, args);
      before = ctx.fingerprints();
      const result = fn(...args);
      reply({ k: 'r', v: rctx().enc(result) });
    } catch (exc) {
      reply({ k: 'e', e: rctx().thrown(exc) });
    }
  }

  checkUse(op, args) {
    const [target, key] = args;
    if (op === 'call') {
      if (typeof target !== 'function') throw new TypeError('not a function');
      return;
    }
    if (op === 'keys') return;
    if (typeof key === 'symbol') {
      if (key === Symbol.iterator || key === Symbol.asyncIterator) return;
      throw new TypeError("this property of the test's objects is not available to your code");
    }
    const name = String(key);
    if (DENY_KEYS.has(name) || (typeof target === 'function' && !FUNCTION_KEYS.has(name))) {
      throw new TypeError(`property ${name.slice(0, 40)} of the test's objects is not available to your code`);
    }
  }

  stop(reason) {
    this.gone = this.gone || reason;
    for (const [, w] of this.promises) w.reject(new LearnerStopped(this.gone));
    this.promises.clear();
    this.keepAlive();
    try { this.worker?.terminate(); } catch { /* ignore */ }
  }
}

// ------------------------------------------------------------------------------------------------ the learner side

const SOURCE = /\.(m?js|jsx|ts|tsx)$/;

function sourceFiles(root) {
  const out = [];
  const walk = (dir, depth) => {
    if (depth > 8) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (SOURCE.test(entry.name) && !/\.d\.ts$/.test(entry.name)) out.push(full);
    }
  };
  walk(root, 0);
  return out;
}

export async function serve(socketPath, root) {
  const { buildSync } = await import(pathToFileURL(path.join(process.cwd(), 'node_modules', 'esbuild', 'lib', 'main.js')).href)
    .then((m) => m.default || m);
  const peer = new Peer('l');
  const builds = new Map();          // session → {dir, entries: file → output}
  const places = path.resolve(root) + path.sep;
  peer.showStack = (e) => {
    const lines = String(e.stack || '').split('\n').filter((l) => l.includes(places) || l.includes('.sf_gen_'));
    return lines.length ? `In your code:\n${lines.slice(0, 6).join('\n')}` : '';
  };
  const options = {
    bundle: true, format: 'esm', platform: 'node', packages: 'external', write: true, splitting: true,
    jsx: 'automatic', absWorkingDir: root, logLevel: 'silent', sourcemap: 'inline', target: 'node26',
    loader: { '.js': 'jsx', '.mjs': 'js' },
  };
  peer.onRequest = async (s, file) => {
    if (typeof file !== 'string') throw new TypeError('bad module');
    const full = path.resolve(root, file);
    if (!full.startsWith(places)) throw new Error('not a file of yours');
    let build = builds.get(s);
    if (!build) {
      const dir = path.join(process.cwd(), `.sf_gen_${process.pid}_${s}`);
      const files = sourceFiles(root);
      let entries = files;
      try {
        buildSync({ ...options, entryPoints: files, outdir: dir, outbase: root, entryNames: '[dir]/[name]' });
      } catch {
        entries = [];                 // one of the files doesn't build: each file on its own when it's asked for
      }
      build = { dir, all: entries.length > 0 };
      builds.set(s, build);
    }
    const rel = path.relative(root, full).replace(/\.(m?js|jsx|ts|tsx)$/, '');
    let out = path.join(build.dir, `${rel}.js`);
    if (!build.all) {
      const single = path.join(build.dir, `single_${Buffer.from(rel).toString('hex')}`);
      try {
        buildSync({ ...options, splitting: false, entryPoints: [full], outfile: path.join(single, 'm.js') });
      } catch (exc) {
        const first = (exc.errors || [])[0];
        throw new SyntaxError(first ? `${first.text} (${first.location?.file}:${first.location?.line})` : String(exc.message));
      }
      out = path.join(single, 'm.js');
    }
    const ns = await import(pathToFileURL(out).href);
    const copy = Object.create(null);
    for (const k of Object.keys(ns)) copy[k] = ns[k];
    return copy;
  };
  peer.start('listen', socketPath);
}

// ------------------------------------------------------------------------------------------------ the checker side

let current = null;

/** The test worker's connection to the learner's process (one per test file: Vitest isolates them). */
export function session() {
  if (current) return current;
  const socketPath = process.env.SF_JS_SOCKET;
  const deadline = Number(process.env.SF_JS_DEADLINE) || null;
  const peer = new Peer('t', { guard: true, deadline });
  peer.start('connect', socketPath);
  current = {
    peer,
    import(file) { return peer.request(1, 'import', [file]); },
  };
  return current;
}

if (isMainThread && process.argv[1] === HERE && process.argv[2] === 'serve') {
  serve(process.argv[3], process.argv[4]).catch((exc) => {
    process.stderr.write(`${exc && exc.stack || exc}\n`);
    process.exit(1);
  });
}
