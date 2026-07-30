/**
 * Minimal typed event emitter.
 *
 * The transport and transfer layers are plain classes rather than hooks — they
 * outlive React renders and are driven by network callbacks — so they need a
 * subscription primitive. Node's EventEmitter is not available in the browser
 * bundle and `EventTarget` loses all type information, so this is the small
 * amount of code that buys full inference on both `emit` and `on`.
 */
export type EventMap = Record<string, (...args: never[]) => void>;

/**
 * The constraint is written as a self-referencing mapped type rather than
 * `Events extends EventMap`. An `interface` has no implicit index signature, so
 * the simpler form rejects every interface callers actually want to pass; this
 * shape only requires that each declared key is a function.
 */
export class Emitter<Events extends { [K in keyof Events]: (...args: never[]) => void }> {
  private readonly handlers = new Map<keyof Events, Set<(...args: never[]) => void>>();

  on<E extends keyof Events>(event: E, handler: Events[E]): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler);
    return () => this.off(event, handler);
  }

  once<E extends keyof Events>(event: E, handler: Events[E]): () => void {
    const wrapped = ((...args: Parameters<Events[E]>) => {
      off();
      (handler as (...a: Parameters<Events[E]>) => void)(...args);
    }) as Events[E];

    const off = this.on(event, wrapped);
    return off;
  }

  off<E extends keyof Events>(event: E, handler: Events[E]): void {
    this.handlers.get(event)?.delete(handler);
  }

  emit<E extends keyof Events>(event: E, ...args: Parameters<Events[E]>): void {
    const set = this.handlers.get(event);
    if (!set) return;

    // Copy before iterating: a handler is allowed to unsubscribe itself, and
    // mutating the live Set mid-iteration would skip the next listener.
    for (const handler of [...set]) {
      try {
        (handler as (...a: Parameters<Events[E]>) => void)(...args);
      } catch (error) {
        // One bad listener must not stop the others, and must never bubble
        // into the socket or data-channel callback that triggered it.
        console.error(`Listener for "${String(event)}" threw:`, error);
      }
    }
  }

  removeAllListeners(event?: keyof Events): void {
    if (event === undefined) this.handlers.clear();
    else this.handlers.delete(event);
  }

  listenerCount(event: keyof Events): number {
    return this.handlers.get(event)?.size ?? 0;
  }
}
