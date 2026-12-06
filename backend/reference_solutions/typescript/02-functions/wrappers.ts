// Function wrappers: debounce, once.

export function debounce<A extends unknown[]>(fn: (...args: A) => void, ms: number): (...args: A) => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return (...args: A) => {
    if (timer !== undefined) clearTimeout(timer);
    timer = setTimeout(() => {
      timer = undefined;
      fn(...args);
    }, ms);
  };
}

export function once<A extends unknown[], R>(fn: (...args: A) => R): (...args: A) => R {
  let state: { done: false } | { done: true; value: R } = { done: false };
  return (...args: A): R => {
    if (!state.done) state = { done: true, value: fn(...args) };
    return state.value;
  };
}
