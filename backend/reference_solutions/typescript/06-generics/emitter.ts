// A typed event emitter.

type Listener<P> = (payload: P) => void;

export class TypedEmitter<Events extends Record<string, unknown>> {
  #listeners: { [E in keyof Events]?: Listener<Events[E]>[] } = {};

  on<E extends keyof Events>(event: E, listener: Listener<Events[E]>): () => void {
    (this.#listeners[event] ??= []).push(listener);
    return () => {
      this.#listeners[event] = this.#listeners[event]?.filter((l) => l !== listener);
    };
  }

  emit<E extends keyof Events>(event: E, payload: Events[E]): void {
    for (const listener of [...(this.#listeners[event] ?? [])]) listener(payload);
  }

  listenerCount<E extends keyof Events>(event: E): number {
    return this.#listeners[event]?.length ?? 0;
  }
}
