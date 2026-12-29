import type { PanelEventMap } from '../../ui/shared/models/panel-events.ts';

export type EventListener<Payload> = (payload: Payload) => void;
export type EventEnvelope<Events extends object, Key extends keyof Events = keyof Events> = Key extends keyof Events ? { type: Key; payload: Events[Key] } : never;

export class EventBus<Events extends object = PanelEventMap> {
  private readonly listeners = new Map<keyof Events, Set<EventListener<never>>>();
  private readonly subscribers = new Set<(event: EventEnvelope<Events>) => void>();

  emit<Key extends keyof Events>(type: Key, payload: Events[Key]): void {
    for (const listener of this.listeners.get(type) ?? []) listener(payload as never);
    for (const subscriber of this.subscribers) subscriber({ type, payload } as unknown as EventEnvelope<Events>);
  }

  subscribe<Key extends keyof Events>(type: Key, listener: EventListener<Events[Key]>): () => void {
    let listeners = this.listeners.get(type);
    if (!listeners) this.listeners.set(type, listeners = new Set());
    listeners.add(listener as EventListener<never>);
    return () => {
      listeners!.delete(listener as EventListener<never>);
      if (!listeners!.size) this.listeners.delete(type);
    };
  }

  subscribeAll(listener: (event: EventEnvelope<Events>) => void): () => void {
    this.subscribers.add(listener);
    return () => { this.subscribers.delete(listener); };
  }
}
