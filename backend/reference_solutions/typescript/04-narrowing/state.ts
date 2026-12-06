// The payment state machine.
import type { PaymentEvent, PaymentState } from './types'
import { assertNever } from './assert'

export function transition(state: PaymentState, event: PaymentEvent): PaymentState {
  if (event.type === "reset") return { status: "idle" };
  switch (state.status) {
    case "idle":
      return event.type === "submit" ? { status: "processing", startedAt: event.at } : state;
    case "processing":
      if (event.type === "success") return { status: "succeeded", receiptId: event.receiptId };
      if (event.type === "failure") return { status: "failed", error: event.error, retryable: event.retryable };
      return state;
    case "failed":
      return event.type === "retry" && state.retryable ? { status: "processing", startedAt: event.at } : state;
    case "succeeded":
      return state;
    default:
      return assertNever(state);
  }
}
