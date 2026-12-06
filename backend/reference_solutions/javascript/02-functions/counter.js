// A counter made with a closure.

export function createCounter({ start = 0, step = 1 } = {}) {
  let count = start;
  return {
    next: () => (count += step),
    reset: () => { count = start; },
    get value() { return count; },
  };
}
