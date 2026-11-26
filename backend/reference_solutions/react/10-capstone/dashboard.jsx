// Capstone — Analytics Dashboard (reference solution)
import { useEffect, useMemo, useState } from 'react';
import { Navigate, useLocation, useSearchParams } from 'react-router-dom';

export const RANGES = ['7d', '30d', '90d'];
export const CHANNELS = ['all', 'organic', 'ads', 'email'];
const DEFAULTS = { range: '30d', channel: 'all' };

export function parseFilters(searchParams) {
  const range = searchParams.get('range');
  const channel = searchParams.get('channel');
  return {
    range: RANGES.includes(range) ? range : DEFAULTS.range,
    channel: CHANNELS.includes(channel) ? channel : DEFAULTS.channel,
  };
}

export function filtersToSearch(filters) {
  const params = new URLSearchParams();
  if (filters.range && filters.range !== DEFAULTS.range) params.set('range', filters.range);
  if (filters.channel && filters.channel !== DEFAULTS.channel) params.set('channel', filters.channel);
  return params.toString();
}

export function computeKpis(rows) {
  const totals = rows.reduce(
    (acc, r) => ({ visits: acc.visits + (r.visits || 0), signups: acc.signups + (r.signups || 0), revenue: acc.revenue + (r.revenue || 0) }),
    { visits: 0, signups: 0, revenue: 0 },
  );
  const conversion = totals.visits ? Math.round((totals.signups / totals.visits) * 1000) / 10 : 0;
  return { ...totals, revenue: Math.round(totals.revenue * 100) / 100, conversion };
}

export function sortRows(rows, key, direction = 'asc') {
  const sign = direction === 'desc' ? -1 : 1;
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => {
      const x = a.row[key];
      const y = b.row[key];
      const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));
      return cmp * sign || a.index - b.index;
    })
    .map(({ row }) => row);
}

export function RequireAuth({ user, children }) {
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return children;
}

const fmtInt = (n) => n.toLocaleString('en-US');
const fmtMoney = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(n);

function useMetrics(api, filters) {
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

function TrendChart({ rows, width = 480, height = 120 }) {
  const byDate = new Map();
  for (const r of rows) byDate.set(r.date, (byDate.get(r.date) || 0) + r.visits);
  const points = [...byDate.entries()].sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(1, ...points.map(([, v]) => v));
  const step = points.length > 1 ? width / (points.length - 1) : 0;
  const d = points.map(([, v], i) => `${i ? 'L' : 'M'}${(i * step).toFixed(1)},${(height - (v / max) * (height - 8) - 4).toFixed(1)}`).join(' ') || 'M0,0';
  return (
    <svg width={width} height={height} role="img" aria-label="Visits over time" viewBox={`0 0 ${width} ${height}`}>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

const COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'channel', label: 'Channel' },
  { key: 'visits', label: 'Visits', format: fmtInt },
  { key: 'signups', label: 'Signups', format: fmtInt },
  { key: 'revenue', label: 'Revenue', format: fmtMoney },
];

function MetricsTable({ rows }) {
  const [sort, setSort] = useState({ key: 'date', direction: 'asc' });
  const sorted = useMemo(() => sortRows(rows, sort.key, sort.direction), [rows, sort]);
  const onSort = (key) => setSort((s) => (s.key === key ? { key, direction: s.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' }));
  return (
    <table>
      <thead>
        <tr>
          {COLUMNS.map((c) => (
            <th key={c.key} scope="col" aria-sort={sort.key === c.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}>
              <button type="button" onClick={() => onSort(c.key)}>
                {c.label}{sort.key === c.key ? (sort.direction === 'asc' ? ' ▲' : ' ▼') : ''}
              </button>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {sorted.map((r) => (
          <tr key={`${r.date}-${r.channel}`}>
            {COLUMNS.map((c) => <td key={c.key}>{c.format ? c.format(r[c.key]) : r[c.key]}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Dashboard({ api }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = parseFilters(searchParams);
  const { status, rows, error, retry } = useMetrics(api, filters);
  const kpis = useMemo(() => computeKpis(rows), [rows]);

  const update = (patch) => setSearchParams(filtersToSearch({ ...filters, ...patch }));

  return (
    <main>
      <h1>Analytics</h1>
      <div>
        <label htmlFor="f-range">Range</label>
        <select id="f-range" value={filters.range} onChange={(e) => update({ range: e.target.value })}>
          {RANGES.map((r) => <option key={r} value={r}>{r}</option>)}
        </select>
        <label htmlFor="f-channel">Channel</label>
        <select id="f-channel" value={filters.channel} onChange={(e) => update({ channel: e.target.value })}>
          {CHANNELS.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
      </div>

      {status === 'loading' && <p role="status">Loading…</p>}
      {status === 'error' && (
        <div role="alert">
          Could not load metrics: {error?.message || 'Unknown error'} <button type="button" onClick={retry}>Retry</button>
        </div>
      )}
      {status === 'success' && rows.length === 0 && <p>No data for these filters</p>}
      {status === 'success' && rows.length > 0 && (
        <>
          <section aria-label="Key metrics">
            <div data-testid="kpi-visits">Visits {fmtInt(kpis.visits)}</div>
            <div data-testid="kpi-signups">Signups {fmtInt(kpis.signups)}</div>
            <div data-testid="kpi-revenue">Revenue {fmtMoney(kpis.revenue)}</div>
            <div data-testid="kpi-conversion">Conversion {kpis.conversion}%</div>
          </section>
          <TrendChart rows={rows} />
          <MetricsTable rows={rows} />
        </>
      )}
    </main>
  );
}
