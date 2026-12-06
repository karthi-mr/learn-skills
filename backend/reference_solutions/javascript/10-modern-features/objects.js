// A strict object (Proxy).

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
