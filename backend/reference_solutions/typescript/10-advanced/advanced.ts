// advanced.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   concurrency.ts  Limited concurrency and settled results
//   pagination.ts   Async pagination
//   memoize.ts      Memoising
//   pipeline.ts     A typed pipeline
//   objects.ts      Typed keys and entries

export { mapLimit, partitionSettled } from './concurrency'
export { paginate } from './pagination'
export type { Page } from './pagination'
export { memoize } from './memoize'
export { Pipeline } from './pipeline'
export { typedKeys, typedEntries } from './objects'
