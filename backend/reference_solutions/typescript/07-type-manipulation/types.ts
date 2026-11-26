// types.ts — reference solution.

export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

export type Mutable<T> = { -readonly [K in keyof T]: T[K] };

export type OptionalKeys<T> = { [K in keyof T]-?: {} extends Pick<T, K> ? K : never }[keyof T];
export type RequiredKeys<T> = Exclude<keyof T, OptionalKeys<T>>;

export type PickByValue<T, V> = { [K in keyof T as T[K] extends V ? K : never]: T[K] };

export type Merge<A, B> = {
  [K in keyof A | keyof B]: K extends keyof B ? B[K] : K extends keyof A ? A[K] : never;
};

export type ElementType<T> = T extends readonly (infer E)[] ? E : never;
export type Unwrap<T> = T extends Promise<infer V> ? Unwrap<V> : T;
export type FirstParam<F extends (...args: never[]) => unknown> =
  Parameters<F> extends [infer A, ...unknown[]] ? A : never;
export type IsNever<T> = [T] extends [never] ? true : false;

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

export type Theme = { colors: Record<string, `#${string}`>; radius: Record<string, number> };

export const THEME = {
  colors: { primary: "#3178c6", danger: "#e11d48" },
  radius: { sm: 4, lg: 12 },
} as const satisfies Theme;
