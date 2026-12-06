// Reference solution — Module 5: Bank Accounts

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   errors.js      The bank's error class
//   validation.js  Checking amounts
//   accounts.js    The account classes
//   transfer.js    Moving money between accounts

export { InsufficientFundsError } from './errors.js'
export { Account, SavingsAccount } from './accounts.js'
export { transfer } from './transfer.js'
