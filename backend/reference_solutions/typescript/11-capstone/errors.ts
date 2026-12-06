// Results and errors.
import { z } from 'zod'

export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };

export type SdkError =
  | { kind: "network"; message: string }
  | { kind: "http"; status: number; message: string | null }
  | { kind: "not-found" }
  | { kind: "validation"; where: "request" | "response"; issues: string[] };

export class SdkRequestError extends Error {
  override name = "SdkRequestError";
  constructor(readonly error: SdkError) {
    super(`SDK request failed: ${error.kind}`);
  }
}

export const issuesOf = (error: z.ZodError): string[] => error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
