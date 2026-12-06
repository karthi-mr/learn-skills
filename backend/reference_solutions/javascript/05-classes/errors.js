// The bank's error class.

export class InsufficientFundsError extends Error {
  constructor(needed, available) {
    super("Insufficient funds");
    this.name = "InsufficientFundsError";
    this.needed = needed;
    this.available = available;
  }
}
