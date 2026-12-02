// Reference solution — Module 3: Order Analytics

const orderValue = (order) => order.items.reduce((sum, item) => sum + item.qty * item.price, 0);
const paid = (orders) => orders.filter((o) => o.status === "paid");

export function revenue(orders) {
  return paid(orders).reduce((sum, o) => sum + orderValue(o), 0);
}

export function spendByCustomer(orders) {
  return paid(orders).reduce((acc, o) => {
    acc[o.customer] = (acc[o.customer] ?? 0) + orderValue(o);
    return acc;
  }, {});
}

export function topProducts(orders, n = 3) {
  const qty = paid(orders)
    .flatMap((o) => o.items)
    .reduce((acc, item) => acc.set(item.sku, (acc.get(item.sku) ?? 0) + item.qty), new Map());
  return [...qty]
    .map(([sku, q]) => ({ sku, qty: q }))
    .toSorted((a, b) => b.qty - a.qty || a.sku.localeCompare(b.sku))
    .slice(0, n);
}

export function setStatus(orders, id, status) {
  return orders.map((o) => (o.id === id ? { ...o, status } : o));
}

export function sortByValue(orders) {
  return orders.toSorted((a, b) => orderValue(b) - orderValue(a) || a.id - b.id);
}

export function allSkus(orders) {
  return [...new Set(orders.flatMap((o) => o.items.map((i) => i.sku)))].sort();
}
