// Loading metrics.
import { useEffect, useState } from 'react'

export function useMetrics(api, filters) {
  const [state, setState] = useState({ status: 'loading', rows: [], error: null });
  const [attempt, setAttempt] = useState(0);
  const { range, channel } = filters;

  useEffect(() => {
    let current = true; // ignore responses for filters that are no longer current
    setState((s) => ({ ...s, status: 'loading', error: null }));
    let request;
    try { request = Promise.resolve(api.getMetrics({ range, channel })); } catch (err) { request = Promise.reject(err); }
    request
      .then(
        (rows) => { if (current) setState({ status: 'success', rows: rows ?? [], error: null }); },
        (error) => { if (current) setState({ status: 'error', rows: [], error }); },
      );
    return () => { current = false; };
  }, [api, range, channel, attempt]);

  return { ...state, retry: () => setAttempt((a) => a + 1) };
}
