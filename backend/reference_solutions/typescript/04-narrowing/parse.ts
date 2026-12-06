// Parsing unknown input safely.
import type { PaymentMethod } from './types'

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
