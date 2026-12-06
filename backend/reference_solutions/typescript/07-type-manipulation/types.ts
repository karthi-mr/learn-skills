// types.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   objectTypes.ts  Mapped object types
//   inference.ts    Conditional types and infer
//   templates.ts    Template literal types
//   theme.ts        The theme (satisfies)

export type { DeepReadonly, Mutable, OptionalKeys, RequiredKeys, PickByValue, Merge } from './objectTypes'
export type { ElementType, Unwrap, FirstParam, IsNever } from './inference'
export { buildPath, createGetters } from './templates'
export type { RouteParams, EventHandlers, Getters } from './templates'
export { THEME } from './theme'
export type { Theme } from './theme'
