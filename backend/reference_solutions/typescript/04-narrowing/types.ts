// Payment methods, states and events (discriminated unions).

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
