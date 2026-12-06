// Sending HTTP requests.

// ── Transport, results, errors, events ──────────────────────────────────────
export type HttpRequest = { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; query?: Record<string, string>; body?: unknown };

export type Transport = (req: HttpRequest) => Promise<{ status: number; body: unknown }>;
