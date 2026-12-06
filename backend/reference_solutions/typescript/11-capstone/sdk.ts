// The entry point: the grader imports this file. The code lives in modules, by what it does:
//   schemas.ts    The data: tasks, statuses, pages (schemas and types)
//   routes.ts     The API's routes and their types
//   transport.ts  Sending HTTP requests
//   errors.ts     Results and errors
//   events.ts     The client's events
//   client.ts     The client

export { TaskSchema, NewTaskSchema } from './schemas'
export type { Task, NewTask, TaskPatch, Page } from './schemas'
export type { Routes, RouteName, RequestOptions } from './routes'
export type { HttpRequest, Transport } from './transport'
export { SdkRequestError } from './errors'
export type { Result, SdkError } from './errors'
export type { SdkEvents } from './events'
export { createClient } from './client'
