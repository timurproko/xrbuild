import { mountPresetMenu } from './preset-menu.js';
import { toast } from './toast.js';
export const PRESETS_KEY = 'xrb.hands.presets.v2';
const LEGACY_KEY = 'xrb.hands.presets';
const PRESET_TABS = new Set(['setup', 'geometry', 'appearance', 'post']);
export function loadPresets(storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(PRESETS_KEY) || 'null');
    if (Array.isArray(saved)) return saved.filter(p => p && typeof p.name === 'string' && p.values && typeof p.values === 'object');
    const legacy = JSON.parse(storage.getItem(LEGACY_KEY) || 'null');
    if (!legacy) return [];
    const merged = new Map();
    for (const section of ['geometry', 'appearance']) for (const preset of legacy[section] ?? []) {
      if (!preset?.name || !preset.values) continue;
      const entry = merged.get(preset.name) ?? { name: preset.name, values: { adjust: {} } };
      Object.assign(entry.values.adjust, preset.values); merged.set(preset.name, entry);
    }
    return [...merged.values()];
  } catch { return []; }
}
async function request(method = 'GET', suffix = '', body) {
  const res = await fetch(`/api/hands/presets${suffix}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await res.json(); if (!res.ok) throw new Error(data.error ?? 'Preset request failed'); return data;
}
export async function importBrowserPresets(api = request, storage = globalThis.localStorage) {
  const presets = loadPresets(storage); if (!presets.length) return;
  const current = await api();
  await api('POST', '/import', { presets, revision: current.revision });
  // Failed imports keep their browser copy so retry never loses authored values.
  storage.removeItem(PRESETS_KEY); storage.removeItem(LEGACY_KEY);
}
/**
 * The base Hands settings (stored as preset "default") are what applies with no preset selected; like Debug, the menu
 * lists only presets the person added, so none are listed until one is added and every listed one can be deleted.
 */
export const BASE_PRESET = 'default';
export const listedPresets = data => ({ ...data, presets: data.presets.filter(p => p.id !== BASE_PRESET) });
/** Workspace persistence adapter; the shared menu owns presentation, never editor write queues. */
export function mountHandsPresets(tabs, providers, { storage = globalThis.localStorage, api = request, onSelected = () => location.reload(), beforeChange = async () => {}, onSwitch = () => () => {}, canImport = async () => true } = {}) {
  const slot = tabs.ownerDocument.createElement('span'); slot.className = 'hands-tab-action xrb-tab-action hands-presets'; tabs.append(slot);
  const fail = error => toast({ title: 'Hand presets', message: error.message, tone: 'err', id: 'hands-presets' });
  let importing=null,imported=false,runContext=null;
  const runState = () => ({ presets: [{ id: runContext.presetId, name: runContext.presetName }], selected: runContext.presetId });
  const ensureImported=()=>{if(imported)return Promise.resolve();return importing??=(async()=>{if(!await canImport())return;await importBrowserPresets(api,storage);imported=true;})().finally(()=>{importing=null;});};
  const menu = mountPresetMenu(slot, {
    classPrefix: 'hands', noun: 'Hands', confirmDelete: true, onSelected, onError: fail,
    load: async () => { if (runContext) return runState(); await ensureImported(); return listedPresets(await api()); },
    mutate: async (operation, args, state) => {
      await beforeChange();
      const revision = state.revision;
      if (operation === 'select') {
        // The caller ends the switch once the editors show the chosen preset; a refused choice ends it here.
        const end = onSwitch();
        try { return listedPresets(await api('PUT', '/selected', { id: args.id, revision })); } catch (error) { end(); throw error; }
      }
      // The base settings stay first, so deleting the selected preset returns to them.
      if (operation === 'reorder') { const order = state.presets.map(p => p.id); order.splice(args.index, 0, ...order.splice(order.indexOf(args.id), 1)); return listedPresets(await api('PUT', '/order', { order: [BASE_PRESET, ...order], revision })); }
      if (operation === 'rename') return listedPresets(await api('PATCH', `/${args.id}`, { name: args.name, revision }));
      if (operation === 'delete') return listedPresets(await api('DELETE', `/${args.id}`, { revision }));
      // Save preset: the values in use (the custom base settings, or the preset in use) replace the chosen preset, or become a new one.
      if (operation === 'save' && args.id) return listedPresets(await api('PUT', `/${args.id}/values`, { from: state.selected, revision }));
      return listedPresets(await api('POST', '', { name: args.name, from: operation === 'duplicate' ? args.id : state.selected, revision }));
    },
    reset: async () => {
      if (document.xrbPanelRestarting) return;
      // Stage all sections before yielding; their shared writer drains revisions in order.
      await Promise.all(providers.map(provider => { const editor = provider.get(); return editor?.applyPreset(editor.presetDefaults()); }));
    },
  });
  const sync = () => { slot.hidden = !PRESET_TABS.has(tabs.querySelector('[role="tab"][aria-selected="true"]')?.dataset.tab); if (slot.hidden) menu.close(); };
  const observer = new MutationObserver(sync); observer.observe(tabs, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] }); sync();
  void ensureImported().catch(fail);
  return { refresh: () => menu.refresh(),
    setRuntime(context) {
      if (JSON.stringify(context ?? null) === JSON.stringify(runContext)) return;
      runContext = context ?? null; menu.close();
      const button = slot.querySelector('[data-presets-button]');
      button.disabled = !!runContext;
      const label = runContext ? `Preset: ${runContext.presetName} — locked while ${runContext.projectName} runs` : 'Presets';
      button.setAttribute('aria-label', label); button.dataset.tooltip = runContext ? 'Locked while app runs' : 'Presets';
      if (runContext) {
        button.dataset.presetId = runContext.presetId; menu.refresh(runState());
      } else {
        delete button.dataset.presetId;
        // Refresh the ordinary selected preset without adopting a late response from another run.
        void api().then(data => { if (!runContext) menu.refresh(listedPresets(data)); }).catch(fail);
      }
    },
    dispose() { observer.disconnect(); menu.dispose(); slot.remove(); } };
}
