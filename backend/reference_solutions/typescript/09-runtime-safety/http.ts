// Fetching JSON safely.
import { z } from 'zod'
import type { Result } from './result'
import { validate } from './validation'
import type { ValidationError } from './validation'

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
