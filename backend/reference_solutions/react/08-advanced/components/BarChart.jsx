// A bar chart.

export function BarChart({ data, width = 300, height = 150 }) {
  const max = Math.max(0, ...data.map((d) => d.value));
  const band = data.length ? width / data.length : 0;
  return (
    <svg width={width} height={height} role="img" aria-label="Bar chart">
      {data.map((d, i) => {
        const h = max > 0 ? (d.value / max) * height : 0;
        return (
          <rect key={d.label} x={i * band} y={height - h} width={band} height={h} fill="currentColor">
            <title>{`${d.label}: ${d.value}`}</title>
          </rect>
        );
      })}
    </svg>
  );
}
