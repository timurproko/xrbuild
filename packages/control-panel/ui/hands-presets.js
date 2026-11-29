import { iconSvg, openFloating, positionFloating } from './design-system.js';
import { toast } from './toast.js';
export const PRESETS_KEY = 'xrb.hands.presets.v2';
const LEGACY_KEY = 'xrb.hands.presets';
const PRESET_TABS = new Set(['setup', 'geometry', 'appearance', 'post']);
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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
/** Workspace-backed menu. Editors retain their own reset/save queues. */
export function mountHandsPresets(tabs, providers, { storage = globalThis.localStorage, api = request, onSelected = () => location.reload(), beforeChange = async () => {} } = {}) {
  const document = tabs.ownerDocument, slot = document.createElement('span');
  slot.className = 'hands-tab-action hands-presets';
  slot.innerHTML = `<button type="button" class="xrb-icon-button" data-presets-button aria-label="Presets" aria-haspopup="menu" aria-expanded="false" data-tooltip="Presets">${iconSvg('settings')}</button>
    <div class="menu hands-presets-menu" role="menu" aria-label="Presets" hidden></div>
    <div class="menu hands-presets-context" role="menu" aria-label="Preset actions" hidden>
      <button type="button" role="menuitem" data-preset-action="rename">Rename</button>
      <button type="button" role="menuitem" data-preset-action="duplicate">Duplicate</button>
      <button type="button" role="menuitem" data-preset-action="delete">Delete</button></div>`;
  tabs.append(slot);
  const button = slot.querySelector('[data-presets-button]'), menu = slot.querySelector('.hands-presets-menu'), context = slot.querySelector('.hands-presets-context');
  const events = new AbortController(), signal = events.signal;
  let state = null, editing = null, contextId = null, busy = false;
  const placement = () => ({ anchor: button, align: 'end' });
  function close() { menu.hidden = context.hidden = true; editing = null; contextId = null; button.setAttribute('aria-expanded', 'false'); }
  const fail = error => toast({ title: 'Hand presets', message: error.message, tone: 'err', id: 'hands-presets' });
  const uniqueName = base => { let name = base, n = 2; while (state.presets.some(p => p.name === name)) { const suffix = ` ${n++}`; name = base.slice(0, 40 - suffix.length) + suffix; } return name; };
  function render() {
    if (!state) return;
    menu.innerHTML = state.presets.map(p => `<button type="button" role="menuitemcheckbox" aria-checked="${p.id === state.selected}" data-preset-id="${p.id}" data-preset-name="${escapeHtml(p.name)}"><span>${escapeHtml(p.name)}</span><span class="hands-preset-check" aria-hidden="true">${p.id === state.selected ? iconSvg('check') : ''}</span></button>`).join('')
      + `<hr role="separator">${editing?.mode === 'add' ? '' : '<button type="button" role="menuitem" data-preset-add>Add preset</button>'}<hr role="separator"><button type="button" role="menuitem" data-preset-reset>Reset to defaults</button>`;
    if (editing) {
      const row = document.createElement('div'); row.className = 'hands-preset-edit';
      row.innerHTML = `<input type="text" data-preset-input maxlength="40" aria-label="Preset name" value="${escapeHtml(editing.value)}">`;
      if (editing.mode === 'rename') menu.querySelector(`[data-preset-id="${editing.id}"]`)?.replaceWith(row); else menu.insertBefore(row, menu.querySelector('hr'));
      const input = row.querySelector('input'); input.focus(); input.select();
    }
    positionFloating(menu, placement());
  }
  async function mutate(method, suffix, body, reload = false) {
    if (busy) return; busy = true; button.disabled = true;
    try {
      await beforeChange();
      const previous = state.selected;
      state = await api(method, suffix, { ...body, revision: state.revision });
      if (reload || previous !== state.selected) { close(); await onSelected(state.selected); } else render();
    } catch (error) { fail(error); state = await api().catch(() => state); render(); }
    finally { busy = false; button.disabled = false; }
  }
  async function open() {
    if (busy) return;
    try { await importBrowserPresets(api, storage); state = await api(); editing = null; menu.hidden = false; render(); button.setAttribute('aria-expanded', 'true'); openFloating(menu, placement()); }
    catch (error) { fail(error); }
  }
  function commitName() {
    const input = menu.querySelector('[data-preset-input]'); if (!input || !editing) return;
    const name = input.value.trim(); if (!name) { editing = null; render(); return; }
    const edit = editing; editing = null;
    void mutate(edit.mode === 'add' ? 'POST' : 'PATCH', edit.mode === 'add' ? '' : `/${edit.id}`, { name, ...(edit.mode === 'add' ? { from: state.selected } : {}) });
  }
  async function resetAll() {
    if (busy) return;
    busy = true; button.disabled = true; close();
    try {
      // Stage every section against its current preset before yielding. The page's shared write queue
      // serializes their revision-refresh/save operations; keep the menu locked until both drains finish.
      await Promise.all(providers.map(provider => {
        const api = provider.get(); return api?.applyPreset(api.presetDefaults());
      }));
    } catch (error) { fail(error); }
    finally { busy = false; button.disabled = false; }
  }
  button.addEventListener('click', () => { if (menu.hidden) void open(); else close(); }, { signal });
  menu.addEventListener('click', event => {
    const item = event.target.closest('[data-preset-id]');
    if (item) { void mutate('PUT', '/selected', { id: item.dataset.presetId }, true); return; }
    if (event.target.closest('[data-preset-add]')) { editing = { mode: 'add', value: uniqueName('Preset') }; render(); }
    if (event.target.closest('[data-preset-reset]')) void resetAll();
  }, { signal });
  menu.addEventListener('keydown', event => {
    if (!event.target.matches('[data-preset-input]')) return;
    if (event.key === 'Enter') { event.preventDefault(); commitName(); }
    else if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); editing = null; render(); }
  }, { signal });
  menu.addEventListener('focusout', event => { if (event.target.matches('[data-preset-input]') && !menu.contains(event.relatedTarget)) commitName(); }, { signal });
  menu.addEventListener('contextmenu', event => {
    const item = event.target.closest('[data-preset-id]'); if (!item) return;
    event.preventDefault(); contextId = item.dataset.presetId;
    for (const action of ['rename', 'delete']) context.querySelector(`[data-preset-action="${action}"]`).hidden = contextId === 'default';
    openFloating(context, { x: event.clientX, y: event.clientY });
  }, { signal });
  context.addEventListener('click', event => {
    const action = event.target.closest('[data-preset-action]')?.dataset.presetAction, id = contextId;
    if (!action || !id) return; context.hidden = true; contextId = null;
    const preset = state.presets.find(p => p.id === id);
    if (action === 'rename') { editing = { mode: 'rename', id, value: preset.name }; render(); }
    else if (action === 'duplicate') void mutate('POST', '', { name: uniqueName(`${preset.name.slice(0, 35)} copy`), from: id });
    else if (action === 'delete') void mutate('DELETE', `/${id}`, {});
  }, { signal });
  document.addEventListener('pointerdown', event => { if (!slot.contains(event.target)) close(); }, { capture: true, signal });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !menu.hidden) { close(); button.focus(); } }, { signal });
  document.defaultView.addEventListener('resize', close, { signal });
  const sync = () => { slot.hidden = !PRESET_TABS.has(tabs.querySelector('[role="tab"][aria-selected="true"]')?.dataset.tab); if (slot.hidden) close(); };
  const observer = new MutationObserver(sync); observer.observe(tabs, { attributes: true, subtree: true, attributeFilter: ['aria-selected'] }); sync();
  void importBrowserPresets(api, storage).catch(fail);
  return { refresh: () => { if (!menu.hidden && !editing) void open(); }, dispose() { observer.disconnect(); events.abort(); slot.remove(); } };
}
