// app.ts — reference solution.
import Ledger, { formatMoney, type Currency } from "./legacy/money.js";

export type CartItem = { name: string; priceCents: number; qty: number };

export function checkoutSummary(items: readonly CartItem[], currency: Currency): string {
  const count = items.reduce((n, item) => n + item.qty, 0);
  const totalCents = items.reduce((sum, item) => sum + item.priceCents * item.qty, 0);
  return `${count} ${count === 1 ? "item" : "items"} · ${formatMoney(totalCents / 100, { currency })}`;
}

export function trackPurchase(win: Window, orderId: string, totalCents: number): boolean {
  if (!win.analytics) return false;
  win.analytics.track("purchase", { orderId, totalCents });
  return true;
}

export function appVersion(): string {
  return typeof __APP_VERSION__ === "undefined" ? "dev" : __APP_VERSION__;
}

export function buildLedger(owner: string, entries: ReadonlyArray<readonly [amount: number, note: string]>): Ledger {
  const ledger = new Ledger(owner);
  for (const [amount, note] of entries) ledger.add(amount, note);
  return ledger;
}
