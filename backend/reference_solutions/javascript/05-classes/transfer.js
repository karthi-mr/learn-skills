// Moving money between accounts.

export function transfer(from, to, amount) {
  from.withdraw(amount);
  to.deposit(amount);
}
