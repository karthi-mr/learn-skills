// The user schema.
import { z } from 'zod'
import type { Result } from './result'
import { validate } from './validation'
import type { ValidationError } from './validation'

export const UserSchema = z.object({
  id: z.string().startsWith("usr_"),
  email: z.string().email(),
  name: z.string().trim().min(1),
  age: z.number().int().min(13).optional(),
  role: z.enum(["admin", "member"]).default("member"),
});

export type User = z.infer<typeof UserSchema>;

export function parseUser(input: unknown): Result<User, ValidationError> {
  return validate(UserSchema, input);
}
