// The account classes.
import { InsufficientFundsError, assertAmount } from './errors'
import type { Transaction } from './types'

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
