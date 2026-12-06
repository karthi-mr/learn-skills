// The API's routes and their types.
import { z } from 'zod'
import { TaskSchema } from './schemas'
import type { NewTask, Page, Task, TaskPatch } from './schemas'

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

export const RESPONSE_SCHEMAS: ResponseSchemas = {
  "GET /tasks": z.object({ items: z.array(TaskSchema), nextCursor: z.string().nullable() }),
  "GET /tasks/:id": TaskSchema,
  "POST /tasks": TaskSchema,
  "PATCH /tasks/:id": TaskSchema,
  "DELETE /tasks/:id": z.object({ deleted: z.literal(true) }),
};
