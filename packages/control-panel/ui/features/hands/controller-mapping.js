// Application > Controllers of a headset app: which controller mapping schema the app uses, and that schema drawn on both
// controllers with a menu per input. Schemas are the workspace's (GET /api/controllers/mappings); built-ins are
// read-only and a Duplicate makes an editable copy. The app's choice saves through the Settings form like every
// setting (`controllerMapping`); a schema's edits save to the store at once, with its revision.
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
  const request = loading = Promise.all([api('GET', ROUTE), map ?? import('/features/hands/controller-map.js'), presets ?? import('/features/shell/preset-menu.js')]).then(([next, module, menu]) => { map = module; presets = menu; store = next; problem = null; return next; })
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

const allSchemas = (s) => [...(s?.builtIns ?? []), ...(s?.schemas ?? [])];
const schemasOf = (s) => allSchemas(s).filter(schema => schema.owner === undefined);
let usage = null;
/** How the page counts the apps using a schema (from the projects it lists); without it, the store's count. */
export const setControllerMappingUsage = (count) => { usage = count; };
const usedBy = (id) => usage?.(id) ?? store?.usedBy?.[id] ?? 0;
const apps = (n) => (n === 1 ? '1 app' : `${n} apps`);
const appActionsOf = (m) => (Array.isArray(m?.controllerActions) ? m.controllerActions : []);

function chosen(m) {
  const id = m?.controllerMapping ?? store?.defaultId ?? 'default';
  return { id, schema: allSchemas(store).find((s) => s.id === id) ?? null };
}

function hint(m) {
  const { schema } = chosen(m);
  if (!schema) return 'This schema was deleted. Builds use Default until you choose another.';
  return '';
}

/**
 * The sections' markup, drawn from the schemas already read (a short loading line before the first read): one section
 * per hand in `hands` (the sides the platform declares), the first carrying the app's schema choice and its notes.
 */
export function controllerSettingsHtml(p, { running = false, hands = ['left', 'right'] } = {}) {
  const m = p.manifest, first = hands[0];
  // Each side inside App's Controllers part, under its own small heading; the schema choice is the part's heading menu.
  const head = (hand) => `<div class="xrb-stack controller-settings-group" data-controller-settings="${esc(p.id)}" data-controller-hand="${hand}"><h4 class="xrb-section-label controller-side-label">${hand === 'left' ? 'Left' : 'Right'}</h4>`;
  if (!store) return hands.map(hand => `${head(hand)}${hand === first ? `<p class="xrb-help" data-controller-loading>${problem ? `Could not read controller schemas: ${esc(problem)}` : 'Reading controller schemas…'}</p>` : ''}</div>`).join('');
  const { id, schema } = chosen(m), readOnly = running || !store.revision;
  const note = hint(m);
  const storeProblem = store.problem ? `<p class="xrb-help field-error" role="alert">${esc(store.problem)}</p>` : '';
  const bindings = schema?.bindings ?? store.defaultBindings ?? schemasOf(store).find(s => s.id === store.defaultId)?.bindings ?? { left: {}, right: {} };
  return hands.map(hand => `${head(hand)}${hand === first ? `<input type="hidden" name="controllerMapping" value="${esc(id)}">${note ? `<p class="xrb-help">${esc(note)}</p>` : ''}${storeProblem}` : ''}
    ${map.controllerMapHtml({ slots: store.slots, bindings, actions: appActionsOf(m), readOnly, hand, showHeading: false, fieldGrid: true, appId: p.id })}
    <p class="xrb-help field-error" data-controller-error hidden></p></div>`).join('');
}

/** Appends the controller sections after the island's own heading, which the App card draws. */
export function fillControllerSettings(island, p, options) {
  island.insertAdjacentHTML('beforeend', controllerSettingsHtml(p, options));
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
  // The section's own view of the choice. Never the shared project: its manifest is the base the save compares with.
  const current = { ...p };
  const error = () => section.querySelector('[data-controller-error]');
  const showError = (message) => { const note = error(); if (note) { note.textContent = message ? `Not saved. ${message}` : ''; note.hidden = !message; } };
  const draw = () => {
    if (!section.isConnected) return;
    dispose();
    const fresh = document.createElement('div');
    fresh.innerHTML = controllerSettingsHtml(current, { running, hands: sections.map(part => part.dataset.controllerHand) });
    // Keep each hand's section mounted and redraw only its controls.
    for (const part of sections) {
      const next = fresh.querySelector(`[data-controller-hand="${part.dataset.controllerHand}"]`);
      part.replaceChildren(...next.childNodes);
    }
    wire();
  };
  const wire = () => {
    for (const part of sections) {
      disposers.push(map.mountControllerMap(part, {
        slots: store.slots,
        onChange: (slot, value) => { void saveBinding(slot, value); },
      }));
    }
    const slot = (section.closest('[data-controller-group]') ?? section.closest('.component-settings-card'))?.querySelector('[data-controller-presets]');
    const version = ++generation;
    if (slot) void mountMenu(slot, () => version === generation);
  };
  async function apply(next) { store = next; }
  // Edits save one after another, each on the bindings the last one left.
  let saving = Promise.resolve();
  function saveBinding(slot, value) {
    saving = saving.then(() => saveOne(slot, value));
    return saving;
  }
  async function saveOne(slot, value) {
    if (running) return;
    const before = chosen(current.manifest).schema?.bindings ?? store.defaultBindings ?? { left: {}, right: {} };
    const bindings = map.setSlotValue(before, slot, value);
    showError('');
    try {
      const saved = await written(api('POST', `${ROUTE}/custom`, { owner: p.id, revision: store.revision, bindings }));
      await apply(saved);
      current.manifest = { ...current.manifest, controllerMapping: saved.id };
      await selectSchema(saved.id);
    } catch (e) {
      await loadControllerMappings(api, true).catch(() => {});
      draw(); showError(e.message); report(e);
    }
  }
  function mountMenu(slot, active) {
    const { mountPresetMenu } = presets;
    if (!slot.isConnected || !active()) return;
    const listed = () => {
      const { id, schema } = chosen(current.manifest);
      return { presets: schemasOf(store).map(({ id, name }) => ({ id, name })), selected: schema && schema.owner === undefined ? id : 'custom' };
    };
    const select = async id => { current.manifest = { ...current.manifest, controllerMapping: id }; await selectSchema(id); };
    const menu = mountPresetMenu(slot, {
      classPrefix: 'controller', noun: 'Controller mapping', label: 'Controller schemas', confirmDelete: true,
      confirmText: (id) => { const n = usedBy(id); return n ? `Delete (${apps(n)} fall back to Default)` : 'Confirm delete'; },
      onError: report,
      load: async () => { await loadControllerMappings(api, true); return listed(); },
      mutate: async (operation, args) => {
        if (operation === 'select') { await select(args.id); return listed(); }
        if (operation === 'save') {
          const bindings = chosen(current.manifest).schema?.bindings ?? store.defaultBindings;
          const saved = await written(api('POST', `${ROUTE}/save`, { ...args, bindings, revision: store.revision }));
          await apply(saved); await select(saved.id); return listed();
        }
        if (operation === 'duplicate') { const saved = await written(api('POST', ROUTE, { from: args.id, name: args.name, revision: store.revision })); await apply(saved); return listed(); }
        if (operation === 'rename') await apply(await written(api('PATCH', `${ROUTE}/${encodeURIComponent(args.id)}`, { name: args.name, revision: store.revision })));
        if (operation === 'delete') {
          const keepValues = chosen(current.manifest).id === args.id;
          const saved = await written(api('DELETE', `${ROUTE}/${encodeURIComponent(args.id)}`, { revision: store.revision, owner: p.id, keepValues }));
          await apply(saved);
          if (saved.id) await select(saved.id);
        }
        if (operation === 'reorder') {
          const users = schemasOf(store).map((s) => s.id).filter((id) => id !== args.id);
          users.splice(args.index, 0, args.id);
          await apply(await written(api('PUT', `${ROUTE}/order`, { order: users, revision: store.revision })));
        }
        return listed();
      },
      reset: async () => {
        await apply(await written(api('POST', `${ROUTE}/reset`, { revision: store.revision })));
        await select(store.defaultId);
      },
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
