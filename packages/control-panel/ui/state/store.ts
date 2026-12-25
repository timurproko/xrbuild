import { useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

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

/** A store that always holds a model, with the merge-and-draw update every editor store offers its controller. */
export interface ModelStore<Model> {
  store: Store<Model>;
  model(): Model;
  /** Merges `patch` and draws before returning: the controller reads the result on its next line. */
  update(patch: Partial<Model>): void;
  /** For a call made while React is drawing (an effect), where a synchronous draw is not allowed. */
  updateLater(patch: Partial<Model>): void;
}

export function createModelStore<Model>(initial: Model): ModelStore<Model> {
  const store = createStore<Model>();
  store.publish(initial);
  const model = () => store.getSnapshot().model!;
  return {
    store, model,
    update: patch => flushSync(() => store.publish({ ...model(), ...patch })),
    updateLater: patch => store.publish({ ...model(), ...patch }),
  };
}

export const useStore = <Model,>(store: Store<Model>): Snapshot<Model> => useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

/**
 * Reads one derived value of the store. The view redraws only when that value changes, so a model that moves for the
 * sake of other views (a drag mark on one row) leaves the rest alone. `select` must return a primitive or a value
 * that is the same object while nothing changed, or React redraws on every read.
 */
export const useStoreSelector = <Model, Selected>(store: Store<Model>, select: (snapshot: Snapshot<Model>) => Selected): Selected =>
  useSyncExternalStore(store.subscribe, () => select(store.getSnapshot()), () => select(store.getSnapshot()));
