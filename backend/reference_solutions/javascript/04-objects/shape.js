// Reference solution — Module 4: Data Shaping Helpers

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   select.js       Picking and omitting keys
//   merge.js        Deep merging plain objects
//   json.js         Safe JSON parsing
//   collections.js  Grouping and de-duplicating

export { pick, omit } from './select.js'
export { deepMerge } from './merge.js'
export { parseJson } from './json.js'
export { groupBy, uniqueBy } from './collections.js'
