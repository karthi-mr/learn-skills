// The data: tasks, statuses, pages (schemas and types).
import { z } from 'zod'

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

export const TaskPatchSchema = z
  .object({ title: z.string().trim().min(1), status: Status, priority: Priority, dueDate: IsoDate.nullable(), tags: z.array(z.string()) })
  .partial()
  .strict();

export type TaskPatch = Partial<Pick<Task, "title" | "status" | "priority" | "dueDate" | "tags">>;

export type Page<T> = { items: T[]; nextCursor: string | null };
