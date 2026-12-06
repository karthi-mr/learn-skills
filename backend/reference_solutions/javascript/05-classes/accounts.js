// The account classes.
import { InsufficientFundsError } from './errors.js'
import { assertAmount } from './validation.js'

export class Account {
  static #nextId = 1;
  #balance = 0;
  #history = [];

  constructor(owner, opening = 0) {
    this.id = Account.#nextId++;
    this.owner = owner;
    if (opening) this.deposit(opening);
  }

  get balance() {
    return this.#balance;
  }

  get history() {
    return this.#history.map((entry) => ({ ...entry }));
  }

  deposit(amount) {
    assertAmount(amount);
    this.#balance += amount;
    this.#history.push({ type: "deposit", amount });
    return this;
  }

  withdraw(amount) {
    assertAmount(amount);
    if (amount > this.#balance) throw new InsufficientFundsError(amount, this.#balance);
    this.#balance -= amount;
    this.#history.push({ type: "withdraw", amount });
    return this;
  }

  static fromJSON({ owner, balance }) {
    return new Account(owner, balance);
  }

  toJSON() {
    return { id: this.id, owner: this.owner, balance: this.#balance };
  }
}

export class SavingsAccount extends Account {
  #withdrawals = 0;

  constructor(owner, opening = 0, rate = 0.04) {
    super(owner, opening);
    this.rate = rate;
  }

  addInterest() {
    const interest = Math.round(this.balance * this.rate * 100) / 100;
    if (interest > 0) this.deposit(interest);
    return this;
  }

  withdraw(amount) {
    if (this.#withdrawals >= 3) throw new Error("Withdrawal limit reached");
    super.withdraw(amount);
    this.#withdrawals++;
    return this;
  }
}
