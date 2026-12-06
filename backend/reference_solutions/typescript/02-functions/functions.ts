// functions.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts     Shared types
//   utils.ts     Small typed functions: clamp, greet, join
//   dates.ts     toDate and its overloads
//   wrappers.ts  Function wrappers: debounce, once
//   async.ts     Async helpers: retries, timeouts

export type { GreetOptions } from './types'
export { clamp, greet, joinAll } from './utils'
export { toDate } from './dates'
export { debounce, once } from './wrappers'
export { retry, TimeoutError, withTimeout } from './async'
