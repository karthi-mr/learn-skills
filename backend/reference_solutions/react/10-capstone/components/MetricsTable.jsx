// The metrics table.
import { useMemo, useState } from 'react'
import { fmtInt, fmtMoney } from '../lib/format.js'
import { sortRows } from '../lib/metrics.js'

const COLUMNS = [
  { key: 'date', label: 'Date' },
  { key: 'channel', label: 'Channel' },
  { key: 'visits', label: 'Visits', format: fmtInt },
  { key: 'signups', label: 'Signups', format: fmtInt },
  { key: 'revenue', label: 'Revenue', format: fmtMoney },
];

export function MetricsTable({ rows }) {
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
