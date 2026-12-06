// payments.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts    Payment methods, states and events (discriminated unions)
//   assert.ts   Exhaustiveness checks
//   methods.ts  Describing methods and their fees
//   state.ts    The payment state machine
//   parse.ts    Parsing unknown input safely

export type { Card, Upi, Wallet, Bank, PaymentMethod, PaymentState, PaymentEvent } from './types'
export { assertNever } from './assert'
export { describeMethod, fee, isCard, cardsOnly } from './methods'
export { transition } from './state'
export { parseMethod } from './parse'
