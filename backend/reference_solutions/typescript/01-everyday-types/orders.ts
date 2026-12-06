// Order status flow.
import type { OrderStatus } from './types'

const FLOW: readonly OrderStatus[] = ["pending", "paid", "shipped", "delivered"];

export function nextStatus(status: OrderStatus): OrderStatus | null {
  return FLOW[FLOW.indexOf(status) + 1] ?? null;
}
