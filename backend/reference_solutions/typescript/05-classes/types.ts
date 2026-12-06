// Shared types.

export type Transaction = { kind: "deposit" | "withdrawal" | "interest"; amountCents: number; balanceAfter: number };
