// bank.ts — reference solution.

export type Transaction = { kind: "deposit" | "withdrawal" | "interest"; amountCents: number; balanceAfter: number };

export class InsufficientFundsError extends Error {
  override name = "InsufficientFundsError";
  constructor(readonly requested: number, readonly available: number) {
    super(`Insufficient funds: requested ${requested}, available ${available}`);
  }
}

function assertAmount(amountCents: number): void {
  if (!Number.isInteger(amountCents) || amountCents <= 0) {
    throw new RangeError(`amount must be a positive whole number of cents, got ${amountCents}`);
  }
}

export abstract class Account {
  #balance: number;
  #history: Transaction[] = [];

  constructor(readonly id: string, readonly owner: string, openingCents = 0) {
    this.#balance = openingCents;
  }

  get balance(): number {
    return this.#balance;
  }

  protected abstract maxWithdrawal(): number;

  protected record(kind: Transaction["kind"], amountCents: number): void {
    this.#balance += kind === "withdrawal" ? -amountCents : amountCents;
    this.#history.push({ kind, amountCents, balanceAfter: this.#balance });
  }

  deposit(amountCents: number): void {
    assertAmount(amountCents);
    this.record("deposit", amountCents);
  }

  withdraw(amountCents: number): void {
    assertAmount(amountCents);
    const available = this.maxWithdrawal();
    if (amountCents > available) throw new InsufficientFundsError(amountCents, available);
    this.record("withdrawal", amountCents);
  }

  statement(): readonly Transaction[] {
    return [...this.#history];
  }
}

export class CheckingAccount extends Account {
  readonly #overdraftLimitCents: number;

  constructor(id: string, owner: string, openingCents = 0, overdraftLimitCents = 0) {
    super(id, owner, openingCents);
    this.#overdraftLimitCents = overdraftLimitCents;
  }

  protected override maxWithdrawal(): number {
    return this.balance + this.#overdraftLimitCents;
  }
}

export class SavingsAccount extends Account {
  protected override maxWithdrawal(): number {
    return Math.max(0, this.balance);
  }

  applyInterest(ratePercent: number): number {
    const interest = Math.round((this.balance * ratePercent) / 100);
    if (interest > 0) this.record("interest", interest);
    return interest;
  }
}

export class Bank {
  #accounts = new Map<string, Account>();
  #nextId = 1;

  open(kind: "checking" | "savings", owner: string, openingCents = 0, overdraftLimitCents = 0): Account {
    const id = `ACC-${String(this.#nextId++).padStart(4, "0")}`;
    const account = kind === "checking"
      ? new CheckingAccount(id, owner, openingCents, overdraftLimitCents)
      : new SavingsAccount(id, owner, openingCents);
    this.#accounts.set(id, account);
    return account;
  }

  get(id: string): Account | undefined {
    return this.#accounts.get(id);
  }

  #require(id: string): Account {
    const account = this.#accounts.get(id);
    if (!account) throw new Error(`Unknown account: ${id}`);
    return account;
  }

  transfer(fromId: string, toId: string, amountCents: number): void {
    const from = this.#require(fromId);
    const to = this.#require(toId);
    from.withdraw(amountCents);          // throws before anything changes if not allowed
    to.deposit(amountCents);
  }

  totalDeposits(): number {
    let total = 0;
    for (const account of this.#accounts.values()) total += account.balance;
    return total;
  }
}
