// Conditional types and infer.

export type ElementType<T> = T extends readonly (infer E)[] ? E : never;

export type Unwrap<T> = T extends Promise<infer V> ? Unwrap<V> : T;

export type FirstParam<F extends (...args: never[]) => unknown> =
  Parameters<F> extends [infer A, ...unknown[]] ? A : never;

export type IsNever<T> = [T] extends [never] ? true : false;
