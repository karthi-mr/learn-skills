// A lazily loaded panel.
import { lazy, Suspense, useMemo } from 'react'

export function LazyPanel({ loader, fallback = <p role="status">Loading…</p>, ...props }) {
  const Component = useMemo(() => lazy(loader), [loader]);
  return (
    <Suspense fallback={fallback}>
      <Component {...props} />
    </Suspense>
  );
}
