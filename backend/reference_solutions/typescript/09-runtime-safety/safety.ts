// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   result.ts      The Result type
//   validation.ts  Validation errors and issues
//   user.ts        The user schema
//   brands.ts      Branded types: e-mails, cents
//   env.ts         Loading the environment
//   http.ts        Fetching JSON safely

export type { Result } from './result'
export type { Issue, ValidationError } from './validation'
export { UserSchema, parseUser } from './user'
export type { User } from './user'
export { toEmail, cents, addCents } from './brands'
export type { Brand, Email, Cents } from './brands'
export { loadEnv } from './env'
export type { Env } from './env'
export { fetchJson, describeError } from './http'
export type { AppError, Fetcher } from './http'
