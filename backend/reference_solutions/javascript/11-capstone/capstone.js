// Reference solution — Module 11: Store, Cache & Utilities

export function createStore(reducer, initialState) {
  let state = initialState;
  const listeners = new Set();

  function dispatch(action) {
    if (action === null || typeof action !== "object" || typeof action.type !== "string") {
      throw new TypeError("Actions must be objects with a string type");
    }
    state = reducer(state, action);
    for (const listener of [...listeners]) {
      try {
        listener(state, action);
      } catch (err) {
        console.error("listener failed:", err);
      }
    }
    return action;
  }

  dispatch({ type: "@@init" });
  return {
    getState: () => state,
    dispatch,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

export class LRUCache {
  #capacity;
  #map = new Map();

  constructor(capacity) {
    if (!(capacity >= 1)) throw new RangeError("capacity must be at least 1");
    this.#capacity = capacity;
  }

  get size() {
    return this.#map.size;
  }

  has(key) {
    return this.#map.has(key);
  }

  get(key) {
    if (!this.#map.has(key)) return undefined;
    const value = this.#map.get(key);
    this.#map.delete(key);
    this.#map.set(key, value);
    return value;
  }

  set(key, value) {
    this.#map.delete(key);
    this.#map.set(key, value);
    if (this.#map.size > this.#capacity) this.#map.delete(this.#map.keys().next().value);
    return this;
  }
}

export function deepEqual(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  if (a instanceof Date) return a.getTime() === b.getTime();
  if (a instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a) if (!b.has(k) || !deepEqual(v, b.get(k))) return false;
    return true;
  }
  if (a instanceof Set) {
    if (a.size !== b.size) return false;
    for (const v of a) if (!b.has(v)) return false;
    return true;
  }
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  return keysA.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
}

export function flatten(array, depth = Infinity) {
  const out = [];
  for (const item of array) {
    if (Array.isArray(item) && depth > 0) out.push(...flatten(item, depth - 1));
    else out.push(item);
  }
  return out;
}

export function promiseAll(items) {
  return new Promise((resolve, reject) => {
    const list = [...items];
    const results = new Array(list.length);
    let remaining = list.length;
    if (remaining === 0) {
      resolve([]);
      return;
    }
    list.forEach((item, i) => {
      Promise.resolve(item).then((value) => {
        results[i] = value;
        remaining -= 1;
        if (remaining === 0) resolve(results);
      }, reject);
    });
  });
}

export function throttle(fn, ms) {
  let waiting = false;
  let pendingArgs = null;

  const startWait = () => {
    waiting = true;
    setTimeout(() => {
      if (pendingArgs) {
        const args = pendingArgs;
        pendingArgs = null;
        fn(...args);
        startWait();
      } else {
        waiting = false;
      }
    }, ms);
  };

  return (...args) => {
    if (waiting) {
      pendingArgs = args;
      return;
    }
    fn(...args);
    startWait();
  };
}
