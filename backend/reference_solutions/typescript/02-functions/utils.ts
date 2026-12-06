// Small typed functions: clamp, greet, join.
import type { GreetOptions } from './types'

export function clamp(value: number, min: number, max: number): number {
  if (min > max) throw new RangeError(`min (${min}) must be <= max (${max})`);
  return Math.min(max, Math.max(min, value));
}

export function greet(name: string, { greeting = "Hello", punctuation = "!" }: GreetOptions = {}): string {
  return `${greeting}, ${name}${punctuation}`;
}

export function joinAll(separator: string, ...parts: Array<string | number>): string {
  return parts.join(separator);
}
