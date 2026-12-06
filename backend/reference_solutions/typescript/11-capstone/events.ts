// The client's events.
import type { SdkError } from './errors'

export type SdkEvents = {
  request: { method: string; path: string };
  response: { method: string; path: string; status: number };
  error: SdkError;
};

export type Listeners = { [E in keyof SdkEvents]: Set<(payload: SdkEvents[E]) => void> };
