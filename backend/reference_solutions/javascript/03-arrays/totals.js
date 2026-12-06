// Order totals and spend.

export const orderValue = (order) => order.items.reduce((sum, item) => sum + item.qty * item.price, 0);

export const paid = (orders) => orders.filter((o) => o.status === "paid");

export function revenue(orders) {
  return paid(orders).reduce((sum, o) => sum + orderValue(o), 0);
}

export function spendByCustomer(orders) {
  return paid(orders).reduce((acc, o) => {
    acc[o.customer] = (acc[o.customer] ?? 0) + orderValue(o);
    return acc;
  }, {});
}
