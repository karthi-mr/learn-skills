// Creating, finding and updating users.
import type { NewUser, Role, User, UserPatch } from './types'

export function createUser(input: NewUser, id: string, now: Date): User {
  return { id, createdAt: now, ...input };
}

export function toLookup(users: readonly User[]): Record<string, User> {
  const lookup: Record<string, User> = {};
  for (const user of users) lookup[user.id] = user;
  return lookup;
}

export function updateUser(lookup: Readonly<Record<string, User>>, id: string, patch: UserPatch): Record<string, User> {
  const current = lookup[id];
  if (!current) throw new Error(`Unknown user: ${id}`);
  return { ...lookup, [id]: { ...current, ...patch } };
}

export function roleCounts(users: readonly User[]): Record<Role, number> {
  const counts: Record<Role, number> = { admin: 0, member: 0, guest: 0 };
  for (const user of users) counts[user.role] += 1;
  return counts;
}
