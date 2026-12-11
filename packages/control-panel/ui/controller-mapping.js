// Settings > Controllers of a headset app: which controller mapping schema the app uses, and that schema drawn on both
// controllers with a menu per input. Schemas are the workspace's (GET /api/controllers/mappings); built-ins are
// read-only and a Duplicate makes an editable copy. The app's choice saves through the Settings form like every
// setting (`controllerMapping`); a schema's edits save to the store at once, with its revision.
import { refreshDropdown } from '/design-system.js';

// The map (and the runtime's slot rules it reads under /sdk/) loads with the schemas, so the page never waits on it.
let map = null, presets = null;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ROUTE = '/api/controllers/mappings';

let store = null, loading = null, problem = null, mounted = null;
const listeners = new Set();

/** The workspace's schemas, read once and kept until a change; `force` reads them again. */
export function loadControllerMappings(api, force = false) {
  if (loading && !force) return loading;
  if (store && !force) return Promise.resolve(store);
  const request = loading = Promise.all([api('GET', ROUTE), map ?? import('/controller-map.js'), presets ?? import('/preset-menu.js')]).then(([next, module, menu]) => { map = module; presets = menu; store = next; problem = null; return next; })
    .catch((error) => { problem = error.message; throw error; })
    .finally(() => { if (loading === request) loading = null; });
  return request;
}
// This page's writes under way. Their change events arrive before or after their answers; while any is under way the
// answers are the newest state, so an event only marks the schemas to be read again once the writes settle.
let writing = 0, changedMeanwhile = false;
async function written(request) {
  writing++;
  try { return await request; } finally {
    // After the caller has stored the answer (it does so as soon as this returns), not before.
    setTimeout(() => { if (--writing === 0 && changedMeanwhile) { changedMeanwhile = false; void refreshAfterChange(); } });
  }
}
let changeApi = null;
async function refreshAfterChange() {
  const before = store?.revision;
  await loadControllerMappings(changeApi, true).catch(() => {});
  // This page's own save already shows (and an open menu stays open); only another page's change is drawn.
  if (store?.revision !== before) mounted?.redraw();
}
/** The schemas changed (on this page or another): read them again and redraw a section on screen if they differ. */
export async function controllerMappingsChanged(api) {
  changeApi = api;
  if (writing) { changedMeanwhile = true; return; }
  await refreshAfterChange();
}
/** Called once the first read lands, so a section drawn before it can be drawn with the schemas. */
export const onControllerMappingsLoaded = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

const schemasOf = (s) => [...(s?.builtIns ?? []).map((b) => ({ ...b, builtIn: true })), ...(s?.schemas ?? [])];
let usage = null;
/** How the page counts the apps using a schema (from the projects it lists); without it, the store's count. */
export const setControllerMappingUsage = (count) => { usage = count; };
const usedBy = (id) => usage?.(id) ?? store?.usedBy?.[id] ?? 0;
const apps = (n) => (n === 1 ? '1 app' : `${n} apps`);
const appActionsOf = (m) => (Array.isArray(m?.controllerActions) ? m.controllerActions : []);

function chosen(m) {
  const id = m?.controllerMapping ?? store?.defaultId ?? 'default';
  return { id, schema: schemasOf(store).find((s) => s.id === id) ?? null };
}

function hint(m) {
  const { schema } = chosen(m);
  if (!schema) return 'This schema was deleted. Builds use Default until you choose another.';
  if (schema.builtIn) return '';
  const n = usedBy(schema.id);
  return `Used by ${apps(n)}. Each gets a change at its next build.`;
}

/** The section's markup, drawn from the schemas already read (a short loading line before the first read). */
export function controllerSettingsHtml(p, { running = false, divider = false } = {}) {
  const m = p.manifest;
  const head = (hand) => `<div class="xrb-stack component-settings-group controller-settings-group${divider || hand === 'right' ? ' xrb-section-divider' : ''}" data-controller-settings="${esc(p.id)}" data-controller-hand="${hand}"><h2>${hand === 'left' ? 'Left' : 'Right'} controller</h2>`;
  if (!store) return ['left', 'right'].map(hand => `${head(hand)}${hand === 'left' ? `<p class="xrb-help" data-controller-loading>${problem ? `Could not read controller schemas: ${esc(problem)}` : 'Reading controller schemas…'}</p>` : ''}</div>`).join('');
  const { id, schema } = chosen(m), readOnly = running || !schema || !!schema.builtIn || !store.revision;
  const note = hint(m);
  const storeProblem = store.problem ? `<p class="xrb-help field-error" role="alert">${esc(store.problem)}</p>` : '';
  const bindings = (schema ?? schemasOf(store).find((s) => s.id === store.defaultId))?.bindings ?? { left: {}, right: {} };
  return ['left', 'right'].map(hand => `${head(hand)}${hand === 'left' ? `<input type="hidden" name="controllerMapping" value="${esc(id)}">${note ? `<p class="xrb-help">${esc(note)}</p>` : ''}${storeProblem}` : ''}
    ${map.controllerMapHtml({ slots: store.slots, bindings, actions: appActionsOf(m), readOnly, hand, showHeading: false })}
    <p class="xrb-help field-error" data-controller-error hidden></p></div>`).join('');
}

/**
 * Wires the map's menus and the owning Settings header's presets menu. `selectSchema(id)` saves the app's choice
 * through its hidden form input; `report` shows an error.
 */
export async function mountControllerSettings(section, p, { api, selectSchema, report = () => {}, running = false }) {
  changeApi = api;
  mounted?.dispose();
  mounted = null;
  if (!section) return;
  if (!store) {
    // A read that failed stays failed (the section says why) until the schemas change.
    if (problem) return;
    const first = !loading;
    try { await loadControllerMappings(api); } catch { /* the section says why */ }
    if (first) for (const listener of listeners) listener();
    return;
  }
  const disposers = [];
  const sections = [...section.parentElement.querySelectorAll(':scope > [data-controller-settings]')].filter(part => part.dataset.controllerSettings === p.id);
  let generation = 0;
  const dispose = () => { generation++; for (const stop of disposers.splice(0)) stop(); };
  const current = p;
  const error = () => section.querySelector('[data-controller-error]');
  const showError = (message) => { const note = error(); if (note) { note.textContent = message ? `Not saved. ${message}` : ''; note.hidden = !message; } };
  const draw = () => {
    dispose();
    const fresh = document.createElement('div');
    fresh.innerHTML = controllerSettingsHtml(current, { running, divider: section.classList.contains('xrb-section-divider') });
    // Section elements stay because Settings tabs point at them; only their contents are redrawn.
    for (const part of sections) {
      const next = fresh.querySelector(`[data-controller-hand="${part.dataset.controllerHand}"]`);
      part.replaceChildren(...next.childNodes);
    }
    wire();
  };
  const wire = () => {
    const { schema } = chosen(current.manifest);
    for (const part of sections) {
      for (const owner of part.querySelectorAll('.dropdown')) refreshDropdown(owner);
      disposers.push(map.mountControllerMap(part, {
        slots: store.slots,
        onChange: (slot, value) => { void saveBinding(schema?.id, slot, value); },
      }));
    }
    const slot = section.closest('.component-settings-card')?.querySelector('[data-controller-presets]');
    const version = ++generation;
    if (slot) void mountMenu(slot, () => version === generation);
  };
  async function apply(next) { store = next; }
  // Edits save one after another, each on the bindings the last one left.
  let saving = Promise.resolve();
  function saveBinding(id, slot, value) {
    saving = saving.then(() => saveOne(id, slot, value));
    return saving;
  }
  async function saveOne(id, slot, value) {
    const schema = store.schemas.find((s) => s.id === id);
    if (!schema) return;
    const bindings = map.setSlotValue(schema.bindings, slot, value);
    // The menu already shows the choice; the store answers with its new revision, or the section shows what is stored.
    store = { ...store, schemas: store.schemas.map((s) => (s.id === id ? { ...s, bindings } : s)) };
    showError('');
    try {
      await apply(await written(api('PUT', `${ROUTE}/${encodeURIComponent(id)}/bindings`, { revision: store.revision, bindings })));
    } catch (e) {
      await loadControllerMappings(api, true).catch(() => {});
      draw(); showError(e.message);
    }
  }
  function mountMenu(slot, active) {
    const { mountPresetMenu } = presets;
    if (!slot.isConnected || !active()) return;
    const builtIns = new Set((store.builtIns ?? []).map((b) => b.id));
    const listed = () => ({ presets: schemasOf(store).map(({ id, name }) => ({ id, name })), selected: chosen(current.manifest).id });
    const menu = mountPresetMenu(slot, {
      classPrefix: 'controller', noun: 'Controllers', confirmDelete: true, readOnlyIds: builtIns, customValues: false,
      confirmText: (id) => { const n = usedBy(id); return n ? `Delete (${apps(n)} fall back to Default)` : 'Confirm delete'; },
      onError: report,
      load: async () => { await loadControllerMappings(api, true); return listed(); },
      mutate: async (operation, args) => {
        if (operation === 'select') { await selectSchema(args.id); return { ...listed(), selected: args.id }; }
        if (operation === 'duplicate') { const saved = await written(api('POST', ROUTE, { from: args.id, name: args.name, revision: store.revision })); await apply(saved); return listed(); }
        if (operation === 'rename') await apply(await written(api('PATCH', `${ROUTE}/${encodeURIComponent(args.id)}`, { name: args.name, revision: store.revision })));
        if (operation === 'delete') await apply(await written(api('DELETE', `${ROUTE}/${encodeURIComponent(args.id)}`, { revision: store.revision })));
        if (operation === 'reorder') {
          const users = store.schemas.map((s) => s.id).filter((id) => id !== args.id);
          const before = schemasOf(store).filter((s) => s.id !== args.id).slice(0, args.index).filter((s) => !builtIns.has(s.id)).length;
          users.splice(before, 0, args.id);
          await apply(await written(api('PUT', `${ROUTE}/order`, { order: users, revision: store.revision })));
        }
        return listed();
      },
      reset: async () => {},
      onSelected: async () => { draw(); },
    });
    // Schemas were loaded with the section. Seed synchronously so the first click never waits for a refresh.
    menu.refresh(listed());
    const button = slot.querySelector('[data-presets-button]');
    button.disabled = running;
    if (running) button.dataset.tooltip = 'Locked while the app runs';
    disposers.push(() => menu.dispose());
  }
  wire();
  mounted = {
    redraw: () => { if (section.isConnected) draw(); },
    dispose,
  };
}
