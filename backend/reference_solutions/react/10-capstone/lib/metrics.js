// KPIs and sorting.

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
