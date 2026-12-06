// bank.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts        Shared types
//   errors.ts       Errors and checks
//   accounts.ts     The account classes
//   bankService.ts  The bank

export type { Transaction } from './types'
export { InsufficientFundsError } from './errors'
export { Account, CheckingAccount, SavingsAccount } from './accounts'
export { Bank } from './bankService'
