// directory.ts — reference solution.

export type Role = "admin" | "member" | "guest";

export interface Entity {
  readonly id: string;
  readonly createdAt: Date;
}

export interface User extends Entity {
  email: string;
  name: string;
  role: Role;
}

export type NewUser = Omit<User, keyof Entity>;
export type UserPatch = Partial<Pick<User, "name" | "email" | "role">>;

export interface Settings {
  theme: "light" | "dark" | "system";
  language: string;
  notifications: { email: boolean; push: boolean };
}

export type SettingsOverrides = {
  theme?: Settings["theme"];
  language?: string;
  notifications?: Partial<Settings["notifications"]>;
};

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

export function mergeSettings(defaults: Settings, overrides: SettingsOverrides): Readonly<Settings> {
  return {
    theme: overrides.theme ?? defaults.theme,
    language: overrides.language ?? defaults.language,
    notifications: { ...defaults.notifications, ...overrides.notifications },
  };
}
