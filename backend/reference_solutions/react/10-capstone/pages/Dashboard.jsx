// The dashboard page.
import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CHANNELS, RANGES, filtersToSearch, parseFilters } from '../lib/filters.js'
import { MetricsTable } from '../components/MetricsTable.jsx'
import { TrendChart } from '../components/TrendChart.jsx'
import { computeKpis } from '../lib/metrics.js'
import { fmtInt, fmtMoney } from '../lib/format.js'
import { useMetrics } from '../hooks/useMetrics.js'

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
