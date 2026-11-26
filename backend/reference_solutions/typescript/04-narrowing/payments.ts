// payments.ts — reference solution.

export type Card = { type: "card"; brand: "visa" | "mastercard" | "amex"; last4: string };
export type Upi = { type: "upi"; vpa: string };
export type Wallet = { type: "wallet"; provider: "paypal" | "applepay" };
export type Bank = { type: "bank"; iban: string };
export type PaymentMethod = Card | Upi | Wallet | Bank;

export type PaymentState =
  | { status: "idle" }
  | { status: "processing"; startedAt: number }
  | { status: "succeeded"; receiptId: string }
  | { status: "failed"; error: string; retryable: boolean };

export type PaymentEvent =
  | { type: "submit"; at: number }
  | { type: "success"; receiptId: string }
  | { type: "failure"; error: string; retryable: boolean }
  | { type: "retry"; at: number }
  | { type: "reset" };

export function assertNever(value: never): never {
  throw new Error(`Unhandled case: ${JSON.stringify(value)}`);
}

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

export function transition(state: PaymentState, event: PaymentEvent): PaymentState {
  if (event.type === "reset") return { status: "idle" };
  switch (state.status) {
    case "idle":
      return event.type === "submit" ? { status: "processing", startedAt: event.at } : state;
    case "processing":
      if (event.type === "success") return { status: "succeeded", receiptId: event.receiptId };
      if (event.type === "failure") return { status: "failed", error: event.error, retryable: event.retryable };
      return state;
    case "failed":
      return event.type === "retry" && state.retryable ? { status: "processing", startedAt: event.at } : state;
    case "succeeded":
      return state;
    default:
      return assertNever(state);
  }
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const nonEmptyString = (v: unknown): v is string => typeof v === "string" && v.length > 0;

export function parseMethod(input: unknown): PaymentMethod {
  if (!isRecord(input)) throw new TypeError("payment method must be an object");
  switch (input.type) {
    case "card": {
      const { brand, last4 } = input;
      if ((brand === "visa" || brand === "mastercard" || brand === "amex") && typeof last4 === "string" && /^\d{4}$/.test(last4)) {
        return { type: "card", brand, last4 };
      }
      throw new TypeError("invalid card");
    }
    case "upi":
      if (nonEmptyString(input.vpa)) return { type: "upi", vpa: input.vpa };
      throw new TypeError("invalid UPI method");
    case "wallet":
      if (input.provider === "paypal" || input.provider === "applepay") return { type: "wallet", provider: input.provider };
      throw new TypeError("invalid wallet");
    case "bank":
      if (nonEmptyString(input.iban)) return { type: "bank", iban: input.iban };
      throw new TypeError("invalid bank account");
    default:
      throw new TypeError(`unknown payment method type: ${String(input.type)}`);
  }
}
