// The trend chart.

export function TrendChart({ rows, width = 480, height = 120 }) {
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
