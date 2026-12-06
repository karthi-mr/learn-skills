// The bank.
import { Account, CheckingAccount, SavingsAccount } from './accounts'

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
