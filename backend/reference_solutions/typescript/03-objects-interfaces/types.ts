// The domain's interfaces and types.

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
