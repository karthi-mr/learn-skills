// An event emitter.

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
