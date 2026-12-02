// Reference solution — Module 2: Function Utilities

export function once(fn) {
  let called = false;
  let result;
  return (...args) => {
    if (!called) {
      called = true;
      result = fn(...args);
    }
    return result;
  };
}

export function memoize(fn) {
  const cache = new Map();
  return (arg) => {
    if (!cache.has(arg)) cache.set(arg, fn(arg));
    return cache.get(arg);
  };
}

export function pipe(...fns) {
  return (input) => fns.reduce((value, fn) => fn(value), input);
}

export function createCounter({ start = 0, step = 1 } = {}) {
  let count = start;
  return {
    next: () => (count += step),
    reset: () => { count = start; },
    get value() { return count; },
  };
}

export function curry(fn) {
  return function curried(...args) {
    if (args.length >= fn.length) return fn(...args);
    return (...more) => curried(...args, ...more);
  };
}

export function debounce(fn, ms) {
  let timer;
  const debounced = (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
  debounced.cancel = () => clearTimeout(timer);
  return debounced;
}
