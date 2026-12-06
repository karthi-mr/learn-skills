// Reports: top products, sorting, SKUs.
import { orderValue, paid } from './totals.js'

export function topProducts(orders, n = 3) {
  const qty = paid(orders)
    .flatMap((o) => o.items)
    .reduce((acc, item) => acc.set(item.sku, (acc.get(item.sku) ?? 0) + item.qty), new Map());
  return [...qty]
    .map(([sku, q]) => ({ sku, qty: q }))
    .toSorted((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku))
    .slice(0, n);
}

export function sortByValue(orders) {
  return orders.toSorted((a, b) => orderValue(b) - orderValue(a) || a.id - b.id);
}

export function allSkus(orders) {
  return [...new Set(orders.flatMap((o) => o.items.map((i) => i.sku)))].sort();
}
