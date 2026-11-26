// safety.ts — reference solution.
import { z } from "zod";

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export type Issue = { path: string; message: string };
export type ValidationError = { kind: "validation"; issues: Issue[] };

const toIssues = (error: z.ZodError): Issue[] =>
  error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));

function validate<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): Result<T, ValidationError> {
  const parsed = schema.safeParse(input);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: { kind: "validation", issues: toIssues(parsed.error) } };
}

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

export type Brand<T, B extends string> = T & { readonly __brand: B };
export type Email = Brand<string, "Email">;
export type Cents = Brand<number, "Cents">;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function toEmail(s: string): Email | null {
  const normalised = s.trim().toLowerCase();
  return EMAIL.test(normalised) ? (normalised as Email) : null;
}

export function cents(n: number): Cents {
  if (!Number.isSafeInteger(n)) throw new RangeError(`cents must be a safe integer, got ${n}`);
  return n as Cents;
}

export function addCents(a: Cents, b: Cents): Cents {
  return cents(a + b);
}

const EnvSchema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  FEATURE_FLAGS: z
    .string()
    .default("")
    .transform((raw) => raw.split(",").map((flag) => flag.trim()).filter(Boolean)),
});
export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(raw: Record<string, string | undefined>): Result<Env, ValidationError> {
  return validate(EnvSchema, raw);
}

export type AppError = ValidationError | { kind: "network"; message: string } | { kind: "http"; status: number };
export type Fetcher = (url: string) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export async function fetchJson<T>(fetcher: Fetcher, url: string, schema: z.ZodType<T, z.ZodTypeDef, unknown>): Promise<Result<T, AppError>> {
  let response: Awaited<ReturnType<Fetcher>>;
  try {
    response = await fetcher(url);
  } catch (thrown) {
    return { ok: false, error: { kind: "network", message: thrown instanceof Error ? thrown.message : String(thrown) } };
  }
  if (!response.ok) return { ok: false, error: { kind: "http", status: response.status } };
  return validate(schema, await response.json());
}

export function describeError(e: AppError): string {
  switch (e.kind) {
    case "network": return `Network error: ${e.message}`;
    case "http": return `HTTP ${e.status}`;
    case "validation": return `Invalid data: ${e.issues.length} ${e.issues.length === 1 ? "issue" : "issues"}`;
    default: {
      const unreachable: never = e;
      return unreachable;
    }
  }
}
