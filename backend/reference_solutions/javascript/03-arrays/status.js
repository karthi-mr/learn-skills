// Updating an order's status immutably.

export function setStatus(orders, id, status) {
  return orders.map((o) => (o.id === id ? { ...o, status } : o));
}
