// Describing methods and their fees.
import type { Card, PaymentMethod, Wallet } from './types'
import { assertNever } from './assert'

const BRAND_NAMES: Record<Card["brand"], string> = { visa: "Visa", mastercard: "Mastercard", amex: "Amex" };

const WALLET_NAMES: Record<Wallet["provider"], string> = { paypal: "PayPal", applepay: "Apple Pay" };

export function describeMethod(method: PaymentMethod): string {
  switch (method.type) {
    case "card": return `${BRAND_NAMES[method.brand]} •••• ${method.last4}`;
    case "upi": return `UPI ${method.vpa}`;
    case "wallet": return WALLET_NAMES[method.provider];
    case "bank": return `Bank •••• ${method.iban.slice(-4)}`;
    default: return assertNever(method);
  }
}

export function fee(method: PaymentMethod, amountCents: number): number {
  switch (method.type) {
    case "card": return Math.round(amountCents * (method.brand === "amex" ? 0.035 : 0.029) + 30);
    case "upi": return 0;
    case "wallet": return Math.round(amountCents * 0.034 + 30);
    case "bank": return Math.min(500, Math.round(amountCents * 0.008));
    default: return assertNever(method);
  }
}

export function isCard(method: PaymentMethod): method is Card {
  return method.type === "card";
}

export function cardsOnly(methods: readonly PaymentMethod[]): Card[] {
  return methods.filter(isCard);
}
