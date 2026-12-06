// Reference solution — Module 2: Function Utilities

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   caching.js      Run once, remember results
//   composition.js  Composing functions: pipe, curry
//   counter.js      A counter made with a closure
//   timing.js       Debouncing

export { once, memoize } from './caching.js'
export { pipe, curry } from './composition.js'
export { createCounter } from './counter.js'
export { debounce } from './timing.js'
