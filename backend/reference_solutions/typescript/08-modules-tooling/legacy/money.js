// legacy/money.js — an old, untyped JavaScript library. Do NOT change it; describe it in money.d.ts.
const SYMBOLS = { USD: "$", EUR: "€", INR: "₹" };

export const VERSION = "2.1.0";

// formatMoney(amount, options?) — options: { currency?: "USD" | "EUR" | "INR" (default "USD"), decimals?: number (default 2) }
export function formatMoney(amount, options = {}) {
  const { currency = "USD", decimals = 2 } = options;
  return `${SYMBOLS[currency]}${amount.toFixed(decimals)}`;
}

// new Ledger(owner) — owner is a string, exposed as a readonly-ish `owner` property.
// add(amount: number, note: string) returns the ledger itself (chainable).
// balance() → number; entries() → a copy of [{ amount, note }] in insertion order.
export default class Ledger {
  #entries = [];
  constructor(owner) { this.owner = owner; }
  add(amount, note) { this.#entries.push({ amount, note }); return this; }
  balance() { return this.#entries.reduce((sum, e) => sum + e.amount, 0); }
  entries() { return this.#entries.map((e) => ({ ...e })); }
}
