// sdk.ts — capstone reference solution: a type-safe, validated Task API SDK.
import { z } from "zod";

// ── Domain ──────────────────────────────────────────────────────────────────
const Status = z.enum(["todo", "doing", "done"]);
const Priority = z.union([z.literal(1), z.literal(2), z.literal(3)]);
const IsoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD");

export const TaskSchema = z.object({
  id: z.string().startsWith("task_"),
  title: z.string().min(1),
  status: Status,
  priority: Priority,
  dueDate: IsoDate.nullable(),
  tags: z.array(z.string()),
});
export type Task = z.infer<typeof TaskSchema>;

export const NewTaskSchema = z
  .object({
    title: z.string().trim().min(1),
    priority: Priority.default(2),
    dueDate: IsoDate.nullable().default(null),
    tags: z.array(z.string()).default([]),
  })
  .strict();
export type NewTask = z.input<typeof NewTaskSchema>;

const TaskPatchSchema = z
  .object({ title: z.string().trim().min(1), status: Status, priority: Priority, dueDate: IsoDate.nullable(), tags: z.array(z.string()) })
  .partial()
  .strict();
export type TaskPatch = Partial<Pick<Task, "title" | "status" | "priority" | "dueDate" | "tags">>;

export type Page<T> = { items: T[]; nextCursor: string | null };

// ── Routes ──────────────────────────────────────────────────────────────────
export type Routes = {
  "GET /tasks": { query: { status?: Task["status"]; cursor?: string }; response: Page<Task> };
  "GET /tasks/:id": { params: { id: string }; response: Task };
  "POST /tasks": { body: NewTask; response: Task };
  "PATCH /tasks/:id": { params: { id: string }; body: TaskPatch; response: Task };
  "DELETE /tasks/:id": { params: { id: string }; response: { deleted: true } };
};
export type RouteName = keyof Routes;

type ParamsPart<R extends RouteName> = Routes[R] extends { params: infer P } ? { params: P } : { params?: never };
type QueryPart<R extends RouteName> = Routes[R] extends { query: infer Q } ? { query?: Q } : { query?: never };
type BodyPart<R extends RouteName> = Routes[R] extends { body: infer B } ? { body: B } : { body?: never };
export type RequestOptions<R extends RouteName> = ParamsPart<R> & QueryPart<R> & BodyPart<R>;

type ResponseSchemas = { [R in RouteName]: z.ZodType<Routes[R]["response"], z.ZodTypeDef, unknown> };
const RESPONSE_SCHEMAS: ResponseSchemas = {
  "GET /tasks": z.object({ items: z.array(TaskSchema), nextCursor: z.string().nullable() }),
  "GET /tasks/:id": TaskSchema,
  "POST /tasks": TaskSchema,
  "PATCH /tasks/:id": TaskSchema,
  "DELETE /tasks/:id": z.object({ deleted: z.literal(true) }),
};

// ── Transport, results, errors, events ──────────────────────────────────────
export type HttpRequest = { method: "GET" | "POST" | "PATCH" | "DELETE"; path: string; query?: Record<string, string>; body?: unknown };
export type Transport = (req: HttpRequest) => Promise<{ status: number; body: unknown }>;
export type Result<T, E> = { ok: true; value: T } | { ok: false; error: E };
export type SdkError =
  | { kind: "network"; message: string }
  | { kind: "http"; status: number; message: string | null }
  | { kind: "not-found" }
  | { kind: "validation"; where: "request" | "response"; issues: string[] };
export type SdkEvents = {
  request: { method: string; path: string };
  response: { method: string; path: string; status: number };
  error: SdkError;
};

export class SdkRequestError extends Error {
  override name = "SdkRequestError";
  constructor(readonly error: SdkError) {
    super(`SDK request failed: ${error.kind}`);
  }
}

const issuesOf = (error: z.ZodError): string[] => error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);

type Listeners = { [E in keyof SdkEvents]: Set<(payload: SdkEvents[E]) => void> };
type LooseOptions = { params?: Record<string, string>; query?: Record<string, string | undefined>; body?: unknown };

export function createClient(transport: Transport) {
  const listeners: Listeners = { request: new Set(), response: new Set(), error: new Set() };

  function emit<E extends keyof SdkEvents>(event: E, payload: SdkEvents[E]): void {
    for (const listener of [...listeners[event]]) listener(payload);
  }

  function on<E extends keyof SdkEvents>(event: E, listener: (payload: SdkEvents[E]) => void): () => void {
    listeners[event].add(listener);
    return () => { listeners[event].delete(listener); };
  }

  function fail<T>(error: SdkError): Result<T, SdkError> {
    emit("error", error);
    return { ok: false, error };
  }

  async function request<R extends RouteName>(route: R, options: RequestOptions<R>): Promise<Result<Routes[R]["response"], SdkError>> {
    const opts = options as LooseOptions;
    const [method, template] = route.split(" ") as [HttpRequest["method"], string];
    const path = template.replace(/:(\w+)/g, (_m, key: string) => encodeURIComponent(opts.params?.[key] ?? ""));

    let body = opts.body;
    if (route === "POST /tasks") {
      const parsed = NewTaskSchema.safeParse(body);
      if (!parsed.success) return fail({ kind: "validation", where: "request", issues: issuesOf(parsed.error) });
      body = { ...parsed.data, status: "todo" };
    } else if (route === "PATCH /tasks/:id") {
      const parsed = TaskPatchSchema.safeParse(body);
      if (!parsed.success) return fail({ kind: "validation", where: "request", issues: issuesOf(parsed.error) });
      body = parsed.data;
    }

    const query: Record<string, string> = {};
    for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) query[k] = String(v);
    const req: HttpRequest = { method, path, ...(Object.keys(query).length ? { query } : {}), ...(body !== undefined ? { body } : {}) };

    emit("request", { method, path });
    let response: Awaited<ReturnType<Transport>>;
    try {
      response = await transport(req);
    } catch (thrown) {
      return fail({ kind: "network", message: thrown instanceof Error ? thrown.message : String(thrown) });
    }
    emit("response", { method, path, status: response.status });

    if (response.status === 404) return fail({ kind: "not-found" });
    if (response.status < 200 || response.status >= 300) {
      const raw = response.body;
      const message = typeof raw === "object" && raw !== null && "error" in raw && typeof raw.error === "string" ? raw.error : null;
      return fail({ kind: "http", status: response.status, message });
    }
    const schema = RESPONSE_SCHEMAS[route] as z.ZodType<Routes[R]["response"], z.ZodTypeDef, unknown>;
    const parsed = schema.safeParse(response.body);
    if (!parsed.success) return fail({ kind: "validation", where: "response", issues: issuesOf(parsed.error) });
    return { ok: true, value: parsed.data };
  }

  const tasks = {
    list: (query: Routes["GET /tasks"]["query"] = {}) => request("GET /tasks", { query }),
    get: (id: string) => request("GET /tasks/:id", { params: { id } }),
    create: (input: NewTask) => request("POST /tasks", { body: input }),
    update: (id: string, patch: TaskPatch) => request("PATCH /tasks/:id", { params: { id }, body: patch }),
    remove: (id: string) => request("DELETE /tasks/:id", { params: { id } }),
    async *all(query: Omit<Routes["GET /tasks"]["query"], "cursor"> = {}): AsyncGenerator<Task, void, undefined> {
      let cursor: string | undefined;
      do {
        const page = await request("GET /tasks", { query: { ...query, cursor } });
        if (!page.ok) throw new SdkRequestError(page.error);
        yield* page.value.items;
        cursor = page.value.nextCursor ?? undefined;
      } while (cursor !== undefined);
    },
  };

  return { request, on, tasks };
}
