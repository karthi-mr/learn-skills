// Loading the environment.
import { z } from 'zod'
import type { Result } from './result'
import { validate } from './validation'
import type { ValidationError } from './validation'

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
