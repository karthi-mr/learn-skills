// Validation errors and issues.
import { z } from 'zod'
import type { Result } from './result'

export type Issue = { path: string; message: string };

export type ValidationError = { kind: "validation"; issues: Issue[] };

const toIssues = (error: z.ZodError): Issue[] =>
  error.issues.map((issue) => ({ path: issue.path.join("."), message: issue.message }));

export function validate<T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): Result<T, ValidationError> {
  const parsed = schema.safeParse(input);
  return parsed.success
    ? { ok: true, value: parsed.data }
    : { ok: false, error: { kind: "validation", issues: toIssues(parsed.error) } };
}
