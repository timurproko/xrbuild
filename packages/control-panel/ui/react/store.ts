import { useSyncExternalStore } from 'react';

export interface Snapshot<Model> {
  model: Model | null;
  /**
   * Counts the redraws that rebuild the view from the state. A control keyed by it is made again, as the string
   * rendering made it again: a value the person changed and the page has not saved yet does not outlive a redraw.
   */
  epoch: number;
}

export interface Store<Model> {
  subscribe(listener: () => void): () => void;
  getSnapshot(): Snapshot<Model>;
  /** Shows `model`; `remount: true` (a redraw of the view) rebuilds its controls. */
  publish(model: Model | null, options?: { remount?: boolean }): void;
}

export function createStore<Model>(): Store<Model> {
  let snapshot: Snapshot<Model> = { model: null, epoch: 0 };
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    getSnapshot: () => snapshot,
    publish(model, { remount = false } = {}) {
      snapshot = { model, epoch: snapshot.epoch + (remount ? 1 : 0) };
      for (const listener of [...listeners]) listener();
    },
  };
}

export const useStore = <Model,>(store: Store<Model>): Snapshot<Model> => useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
