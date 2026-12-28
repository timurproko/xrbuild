// The Controllers tab of a headset app: both controllers drawn with a menu per input. Their bindings are a Headset Run value
// (`controllers`), saved like every Run value and kept in Headset Run presets, so the Run presets icon in the block's header
// saves, applies and resets them with Display. Without a saved value the app's own mapping shows: the schema its app.json
// `controllerMapping` names in the workspace store (GET /api/controllers/mappings), or Default.
// The map (and the runtime's slot rules it reads under /sdk/) loads with the store, so the page never waits on it.
let map = null;

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const ROUTE = '/api/controllers/mappings';

let store = null, loading = null, problem = null, mounted = null;
const listeners = new Set();

/** The workspace's schemas, read once and kept until a change; `force` reads them again. */
export function loadControllerMappings(api, force = false) {
  if (loading && !force) return loading;
  if (store && !force) return Promise.resolve(store);
  const request = loading = Promise.all([api('GET', ROUTE), map ?? import('/features/hands/controller-map.js')]).then(([next, module]) => { map = module; store = next; problem = null; return next; })
    .catch((error) => { problem = error.message; throw error; })
    .finally(() => { if (loading === request) loading = null; });
  return request;
}
/** Called once the first read lands, so a section drawn before it can be drawn with the schemas. */
export const onControllerMappingsLoaded = (listener) => { listeners.add(listener); return () => listeners.delete(listener); };

const allSchemas = (s) => [...(s?.builtIns ?? []), ...(s?.schemas ?? [])];
const appActionsOf = (m) => (Array.isArray(m?.controllerActions) ? m.controllerActions : []);

/** The schema the app's own `controllerMapping` names; null when it was deleted. */
function ownSchema(m) {
  const id = m?.controllerMapping ?? store?.defaultId ?? 'default';
  return allSchemas(store).find((s) => s.id === id) ?? null;
}
/** The app's own bindings: its schema's, or Default's when that schema is gone, as a build would take them. */
function ownBindings(m) {
  return ownSchema(m)?.bindings ?? store.defaultBindings ?? allSchemas(store).find(s => s.id === store.defaultId)?.bindings ?? { left: {}, right: {} };
}

/**
 * The sections' markup, drawn from the schemas already read (a short loading line before the first read): one section
 * per hand in `hands` (the sides the platform declares, or the one its Left and Right tabs show). `saved()` is the app's saved
 * Headset Run bindings, or null. `heading: false` leaves out each section's Left or Right title, which a tab gives instead.
 */
export function controllerSettingsHtml(p, { running = false, hands = ['left', 'right'], saved = () => null, heading = true } = {}) {
  const m = p.manifest, first = hands[0];
  const head = (hand) => `<div class="ds-stack controller-settings-group" data-controller-settings="${esc(p.id)}" data-controller-hand="${hand}">${heading ? `<h4 class="ds-section-label controller-side-label">${hand === 'left' ? 'Left' : 'Right'}</h4>` : ''}`;
  if (!store) return hands.map(hand => `${head(hand)}${hand === first ? `<p class="ds-help" data-controller-loading>${problem ? `Could not read controller schemas: ${esc(problem)}` : 'Reading controller schemas…'}</p>` : ''}</div>`).join('');
  const chosen = saved();
  const note = !chosen && !ownSchema(m) ? `<p class="ds-help">This app's own mapping was deleted. Builds use Default until you change a binding or choose a Run preset.</p>` : '';
  const storeProblem = store.problem ? `<p class="ds-help field-error" role="alert">${esc(store.problem)}</p>` : '';
  return hands.map(hand => `${head(hand)}${hand === first ? `${note}${storeProblem}` : ''}
    <div data-controller-map-host style="display: contents"></div></div>`).join('');
}

/** Draws the controller sections in the island, which the Controllers tab owns, in place of what it showed. */
export function fillControllerSettings(island, p, options) {
  island.innerHTML = controllerSettingsHtml(p, options);
}

/**
 * Wires the map's menus. A menu choice calls `edit(change)`, where `change(saved)` turns the saved bindings (null: none
 * saved) into the bindings to save; `edit` saves them as the app's Headset Run value and draws the card again.
 */
export async function mountControllerSettings(section, p, { api, edit, saved = () => null, report = () => {}, running = false, heading = true }) {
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
  const dispose = () => { for (const stop of disposers.splice(0)) stop(); };
  const draw = () => {
    if (!section.isConnected) return;
    dispose();
    const fresh = document.createElement('div');
    fresh.innerHTML = controllerSettingsHtml(p, { running, saved, heading, hands: sections.map(part => part.dataset.controllerHand) });
    // Keep each hand's section mounted and redraw only its controls.
    for (const part of sections) part.replaceChildren(...fresh.querySelector(`[data-controller-hand="${part.dataset.controllerHand}"]`).childNodes);
    wire();
  };
  const wire = () => {
    for (const part of sections) {
      const hand = part.dataset.controllerHand;
      disposers.push(map.mountControllerMap(part.querySelector('[data-controller-map-host]'), {
        slots: store.slots, bindings: saved() ?? ownBindings(p.manifest), actions: appActionsOf(p.manifest), readOnly: running, hand, showHeading: false, fieldGrid: true, appId: p.id,
        onChange: (slot, value) => {
          if (running) return;
          // From the saved bindings at the moment the edit is written, so quick edits in a row build on one another.
          Promise.resolve(edit((current) => map.setSlotValue(current ?? ownBindings(p.manifest), slot, value))).catch(report);
        },
      }));
    }
  };
  wire();
  mounted = { redraw: draw, dispose };
}

/**
 * Fills a Controllers tab island (fillControllerSettings) and wires it (mountControllerSettings); the returned function
 * unwires it. The app's Settings card and the Design library's Controller map page both draw the island through this one
 * call, so the page shows what the app draws.
 */
export function mountControllerIsland(island, p, { hands, api, edit, saved = () => null, report = () => {}, running = false, heading = true }) {
  fillControllerSettings(island, p, { running, hands, saved, heading });
  void mountControllerSettings(island.querySelector('[data-controller-settings]'), p, { api, report, running, saved, edit, heading });
  // With the schemas read, the call above has mounted before it returns. The undo can run after a newer island mounted
  // (the Controllers section undoes after React's commit), so it takes away only this island's mount.
  const own = mounted;
  return () => { if (own && mounted === own) void mountControllerSettings(null, null, { api, report }); };
}
