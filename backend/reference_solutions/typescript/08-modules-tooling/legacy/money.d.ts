// legacy/money.d.ts — types for the untyped legacy/money.js library.

export type Currency = "USD" | "EUR" | "INR";

export interface MoneyOptions {
  currency?: Currency;
  decimals?: number;
}

export interface LedgerEntry {
  amount: number;
  note: string;
}

export declare const VERSION: "2.1.0";

export declare function formatMoney(amount: number, options?: MoneyOptions): string;

export default class Ledger {
  readonly owner: string;
  constructor(owner: string);
  add(amount: number, note: string): this;
  balance(): number;
  entries(): readonly LedgerEntry[];
}
