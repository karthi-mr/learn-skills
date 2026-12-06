// The client.
import { z } from 'zod'
import type { HttpRequest, Transport } from './transport'
import type { Listeners, SdkEvents } from './events'
import { NewTaskSchema, TaskPatchSchema } from './schemas'
import type { NewTask, Task, TaskPatch } from './schemas'
import { RESPONSE_SCHEMAS } from './routes'
import type { RequestOptions, RouteName, Routes } from './routes'
import { SdkRequestError, issuesOf } from './errors'
import type { Result, SdkError } from './errors'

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
