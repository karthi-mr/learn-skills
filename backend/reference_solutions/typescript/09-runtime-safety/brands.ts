// Branded types: e-mails, cents.

export type Brand<T, B extends string> = T & { readonly __brand: B };

export type Email = Brand<string, "Email">;

export type Cents = Brand<number, "Cents">;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function toEmail(s: string): Email | null {
  const normalised = s.trim().toLowerCase();
  return EMAIL.test(normalised) ? (normalised as Email) : null;
}

export function cents(n: number): Cents {
  if (!Number.isSafeInteger(n)) throw new RangeError(`cents must be a safe integer, got ${n}`);
  return n as Cents;
}

export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}
