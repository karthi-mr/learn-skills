// useFetch.
import { useEffect, useState } from 'react'

// 5. Generic fetch hook
export type FetchState<T> =
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: Error };

export function useFetch<T>(url: string, parse: (raw: unknown) => T): FetchState<T> {
  const [state, setState] = useState<FetchState<T>>({ status: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    (async () => {
      try {
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const raw: unknown = await res.json();
        const data = parse(raw);
        if (!controller.signal.aborted) setState({ status: 'success', data });
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setState({ status: 'error', error: err instanceof Error ? err : new Error(String(err)) });
      }
    })();
    return () => controller.abort();
  }, [url, parse]);

  return state;
}
