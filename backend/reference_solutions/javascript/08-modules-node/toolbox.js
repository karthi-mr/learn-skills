// Reference solution — Module 8: CLI & Config Utilities

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   cli.js      Command-line arguments
//   env.js      Environment files
//   semver.js   Semantic versions
//   url.js      Building URLs
//   emitter.js  An event emitter

export { parseArgs } from './cli.js'
export { parseEnv } from './env.js'
export { satisfies } from './semver.js'
export { buildUrl } from './url.js'
export { createEmitter } from './emitter.js'
