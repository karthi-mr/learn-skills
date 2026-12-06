// Template literal types.

export type RouteParams<Path extends string> =
  Path extends `${string}:${infer Param}/${infer Rest}`
    ? { [K in Param | keyof RouteParams<`/${Rest}`>]: string }
    : Path extends `${string}:${infer Param}`
      ? { [K in Param]: string }
      : {};

export type EventHandlers<E extends string> = { [K in E as `on${Capitalize<K>}`]: () => void };

export type Getters<T> = { [K in keyof T as `get${Capitalize<K & string>}`]: () => T[K] };

export function buildPath<P extends string>(path: P, params: RouteParams<P>): string {
  const values: Record<string, string> = params;
  return path.replace(/:(\w+)/g, (_match, name: string) => encodeURIComponent(values[name] ?? ""));
}

export function createGetters<T extends Record<string, unknown>>(obj: T): Getters<T> {
  const entries = Object.entries(obj).map(([key, value]) => [`get${key[0]!.toUpperCase()}${key.slice(1)}`, () => value]);
  return Object.fromEntries(entries) as Getters<T>;
}
