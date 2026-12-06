// The user schema and types.
import { z } from 'zod'

// 3. Validated API types
export const userSchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1),
  email: z.string().email(),
  role: z.enum(['admin', 'member']),
});

export type User = z.infer<typeof userSchema>;

export function parseUser(data: unknown): User {
  return userSchema.parse(data);
}

// 4. Derived types
export type UserPreview = Pick<User, 'id' | 'name'>;

export type UserUpdate = Partial<Omit<User, 'id'>>;
