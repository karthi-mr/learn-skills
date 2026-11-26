// basics.ts — reference solution.

export type Currency = "USD" | "EUR" | "INR";

const SYMBOLS: Record<Currency, string> = { USD: "$", EUR: "€", INR: "₹" };

export function formatPrice(cents: number, currency: Currency = "USD"): string {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new RangeError(`cents must be a non-negative whole number, got ${cents}`);
  }
  return `${SYMBOLS[currency]}${(cents / 100).toFixed(2)}`;
}

export function parseAge(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const age = Number(trimmed);
  return age <= 150 ? age : null;
}

export interface Person {
  first: string;
  middle?: string;
  last: string;
}

export function fullName(person: Person): string {
  const middle = person.middle ? `${person.middle[0]!.toUpperCase()}.` : "";
  return [person.first, middle, person.last].filter(Boolean).join(" ");
}

export function average(values: readonly number[]): number | undefined {
  if (values.length === 0) return undefined;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function countWords(text: string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const word of text.toLowerCase().match(/[a-z0-9']+/g) ?? []) {
    counts[word] = (counts[word] ?? 0) + 1;
  }
  return counts;
}
