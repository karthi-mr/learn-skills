// directory.ts — reference solution.

// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   types.ts     The domain's interfaces and types
//   users.ts     Creating, finding and updating users
//   settings.ts  Merging settings

export type { Role, Entity, User, NewUser, UserPatch, Settings, SettingsOverrides } from './types'
export { createUser, toLookup, updateUser, roleCounts } from './users'
export { mergeSettings } from './settings'
