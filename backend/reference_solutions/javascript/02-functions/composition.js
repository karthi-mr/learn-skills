// Composing functions: pipe, curry.

export function pipe(...fns) {
  return (input) => fns.reduce((value, fn) => fn(value), input);
}

export function curry(fn) {
  return function curried(...args) {
    if (args.length >= fn.length) return fn(...args);
    return (...more) => curried(...args, ...more);
  };
}
