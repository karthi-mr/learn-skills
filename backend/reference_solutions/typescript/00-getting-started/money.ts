// Prices.
import type { Currency } from './types'

const SYMBOLS: Record<Currency, string> = { USD: "$", EUR: "€", INR: "₹" };

export function formatPrice(cents: number, currency: Currency = "USD"): string {
  if (!Number.isInteger(cents) || cents < 0) {
    throw new RangeError(`cents must be a non-negative whole number, got ${cents}`);
  }
  return `${SYMBOLS[currency]}${(cents / 100).toFixed(2)}`;
}
