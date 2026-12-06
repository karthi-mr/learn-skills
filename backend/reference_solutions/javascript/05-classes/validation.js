// Checking amounts.

export const assertAmount = (amount) => {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) {
    throw new RangeError("Amount must be a positive number");
  }
};
