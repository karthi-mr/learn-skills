// generics.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   collections.ts  Generic collection helpers
//   emitter.ts      A typed event emitter
//   cache.ts        A generic LRU cache
//   result.ts       A Result type
//   repository.ts   A generic repository

export { groupBy, pluck, sortBy } from './collections'
export { TypedEmitter } from './emitter'
export { LruCache } from './cache'
export { tryCatch } from './result'
export type { Result } from './result'
export { createRepository } from './repository'
