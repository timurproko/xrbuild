import { mountPresetMenu } from './preset-menu.js';

/** Not a preset id: the app's Run values match no saved preset. */
export const CUSTOM_RUN = '~custom';
const sorted = list => [...list].sort().join(',');
/** Whether two Run value sets start the app the same way; a 3D display always runs fullscreen, so its flag does not count. */
export function sameRunValues(a, b) {
  if (!a || !b || runPresetKind(a) !== runPresetKind(b)) return false;
  if (a.headset) return ['hands', 'controllers', 'handRay', 'controllerModels'].every(key => a.headset[key] === b.headset[key]);
  return a.display === b.display && Number(a.monitor) === Number(b.monitor) && a.flat === b.flat
    && sorted(a.inputs) === sorted(b.inputs) && (a.display !== 'desktop' || a.fullscreen === b.fullscreen);
}
/** Which Run platform a preset or a set of Run values belongs to: every platform lists only its own presets. */
// An owner-qualified record (a declared plugin platform's) is its own kind, never a built-in list's.
export const runPresetKind = values => values?.runPlatform ? String(values.runPlatform) : values?.headset ? 'headset' : values?.platform === 'browser' ? 'browser' : 'desktop';
export const runValues = p => ({ ...(p.platform ? { platform: p.platform } : {}), display: p.display, monitor: p.monitor, inputs: [...p.inputs], fullscreen: p.fullscreen, flat: p.flat, ...(p.headset ? { headset: { ...p.headset } } : {}) });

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
 * the preset it last used, `apply(values)` writes values to the app, and `defaults()` are what Reset puts back.
 */
export function mountRunPresets(slot, { store, current, chosen, choose, apply, defaults, onError, compatible = () => true }) {
  const view = () => {
    const s = store.get();
    const presets = s.presets.filter(compatible), preset = presets.find(p => p.id === chosen());
    return { presets, revision: s.revision, selected: preset && sameRunValues(preset, current()) ? preset.id : CUSTOM_RUN };
  };
  const save = next => { store.set(next); return view(); };
  const menu = mountPresetMenu(slot, {
    classPrefix: 'run', noun: 'Run', onError,
    load: async () => { await store.ensure(); return view(); },
    mutate: async (operation, args, state) => {
      const revision = state.revision, s = store.get();
      if (operation === 'select') {
        const preset = s.presets.find(p => p.id === args.id);
        if (!preset) throw new Error('Run preset is missing');
        choose(preset.id); await apply(runValues(preset)); return view();
      }
      if (operation === 'reorder') {
        const visible = s.presets.filter(compatible).map(p => p.id);
        visible.splice(args.index, 0, ...visible.splice(visible.indexOf(args.id), 1));
        const order = s.presets.map(p => compatible(p) ? visible.shift() : p.id);
        return save(await store.api('PUT', '/order', { order, revision }));
      }
      if (operation === 'rename') return save(await store.api('PATCH', `/${args.id}`, { name: args.name, revision }));
      if (operation === 'delete') return save(await store.api('DELETE', `/${args.id}`, { revision }));
      if (operation === 'save' && args.id) { const next = await store.api('PUT', `/${args.id}/values`, { values: current(), revision }); choose(args.id); return save(next); }
      const source = operation === 'duplicate' ? s.presets.find(p => p.id === args.id) : null;
      const next = await store.api('POST', '', { name: args.name, values: source ? runValues(source) : current(), revision });
      if (operation === 'save' && next.id) choose(next.id);
      return save(next);
    },
    reset: async () => { choose(''); await apply(defaults()); },
  });
  const unlisten = store.listen(() => menu.refresh());
  return { refresh: () => menu.refresh(), close: () => menu.close(), dispose() { unlisten(); menu.dispose(); } };
}
