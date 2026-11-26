// functions.ts — reference solution.

export function clamp(value: number, min: number, max: number): number {
  if (min > max) throw new RangeError(`min (${min}) must be <= max (${max})`);
  return Math.min(max, Math.max(min, value));
}

export type GreetOptions = { greeting?: string; punctuation?: "!" | "." | "?" };

export function greet(name: string, { greeting = "Hello", punctuation = "!" }: GreetOptions = {}): string {
  return `${greeting}, ${name}${punctuation}`;
}

export function joinAll(separator: string, ...parts: Array<string | number>): string {
  return parts.join(separator);
}

export function toDate(value: string): Date;
export function toDate(value: number): Date;
export function toDate(value: Date): Date;
export function toDate(value: null): null;
export function toDate(value: string | number | Date | null): Date | null {
  if (value === null) return null;
  const date = new Date(value instanceof Date ? value.getTime() : value);
  if (Number.isNaN(date.getTime())) throw new RangeError(`invalid date: ${String(value)}`);
  return date;
}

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

export async function retry<T>(fn: () => Promise<T>, attempts: number): Promise<T> {
  let lastError: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

export class TimeoutError extends Error {
  constructor(ms: number) {
    super(`timed out after ${ms} ms`);
    this.name = "TimeoutError";
  }
}

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new TimeoutError(ms)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error: unknown) => { clearTimeout(timer); reject(error); },
    );
  });
}
