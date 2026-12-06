// Errors and checks.

export class InsufficientFundsError extends Error {
  override name = "InsufficientFundsError";
  constructor(readonly requested: number, readonly available: number) {
    super(`Insufficient funds: requested ${requested}, available ${available}`);
  }
}

export function assertAmount(amountCents: number): void {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new RangeError(`amount must be a positive whole number of cents, got ${amountCents}`);
  }
}
