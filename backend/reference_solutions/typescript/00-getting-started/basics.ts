// basics.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts   Shared types
//   money.ts   Prices
//   people.ts  People: ages, names
//   stats.ts   Numbers and words

export type { Currency, Person } from './types'
export { formatPrice } from './money'
export { parseAge, fullName } from './people'
export { average, countWords } from './stats'
