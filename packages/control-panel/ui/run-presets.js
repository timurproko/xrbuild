import { mountPresetMenu } from './preset-menu.js';

import { presetMenuView, presetRecordContext, runPresetCompletion, runPresetOperation, runRecordKind, runRecordValues, sameRunRecords } from './run-preset-model.js';

export { CUSTOM_RUN } from './run-preset-model.js';
// Compatibility exports for record-shaped callers. The checked registry owns all classification and codec decisions.
export const sameRunValues = (a, b, registry) => sameRunRecords(registry, a, b);
export const runPresetKind = (values, registry) => runRecordKind(registry, values);
export const runValues = (record, registry) => runRecordValues(registry, record);

async function request(method, suffix = '', body) {
  const res = await fetch(`/api/run/presets${suffix}`, { method, cache: 'no-store', headers: { 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? 'Run preset request failed');
  return data;
}

/** The workspace's Run presets, read once and kept until `run-presets-changed` reloads them. */
export function runPresetStore({ api = request } = {}) {
  let store = null, reading = null;
  const listeners = new Set();
  const reload = () => (reading ??= api('GET').then(next => { store = next; for (const fn of listeners) fn(store); return store; }).finally(() => { reading = null; }));
  return {
    get: () => store,
    ensure: async () => store ?? reload(),
    reload,
    set(next) { store = next; return store; },
    listen(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    api,
  };
}

/**
 * The presets icon on the Run tab. `current()` gives the selected app's Run values, `chosen()`/`choose(id)` remember
 * the preset it last used and `apply(values)` writes values to the app. Registry and run defaults are observed from
 * the page, never chosen here. A direct `context()` can supply the model's entry/values without a record round trip.
 */
export function mountRunPresets(slot, { store, registry, context, current, chosen, choose, apply, runDefaults = () => null, onError }) {
  const input = () => ({ ...(context ? context() : presetRecordContext(registry(), current())), store: store.get(), chosen: chosen(), runDefaults: runDefaults() });
  const view = () => presetMenuView(input());
  const execute = async effects => {
    for (const effect of effects) {
      if (effect.type === 'choose') choose(effect.id);
      else if (effect.type === 'apply') await apply(effect.values);
      else if (effect.type === 'store') store.set(effect.store);
      else if (effect.type === 'request') {
        const next = await store.api(effect.method, effect.suffix, effect.body);
        await execute(runPresetCompletion(effect, next));
      }
    }
  };
  const menu = mountPresetMenu(slot, {
    classPrefix: 'run', noun: 'Run', onError,
    load: async () => { await store.ensure(); return view(); },
    mutate: async (operation, args, state) => {
      await execute(runPresetOperation(input(), operation, args, state.revision));
      return view();
    },
    reset: async () => { await execute(runPresetOperation(input(), 'reset')); },
  });
  const unlisten = store.listen(() => menu.refresh());
  return { refresh: () => menu.refresh(), close: () => menu.close(), dispose() { unlisten(); menu.dispose(); } };
}
