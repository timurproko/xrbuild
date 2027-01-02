import { pageLoading } from '../features/shell/page-loading.js';
import { whenShown } from '../shared/prerender.js';
import { IDLE_RATE, headerRateText, headerRateTone } from '../features/apps/header-rates.js';
import { handsActivity } from '../features/hands/hands-activity.js';
import { toast, closeToast, listenForToasts } from '../design-system/enhancers/toast.js';
import { mountToolNavigation, isPanelUnavailable } from '../features/shell/navigation.js';
import { openColorPopover, closeColorPopover, installNumberSteppers } from '../design-system/design-system.js';
import { mountHandsShell } from '../features/hands/hands-shell.js';
import { mountProviderRecorder } from '../features/hands/hands-recorder.js';
import { mountHandLayers } from '../features/hands/hands-layers.js';
import { handMeshDisplayName } from '../shared/models/hand-mesh-name.ts';
import { LAYER_COLORS, layerColorKey } from '../features/hands/hands-layer-slots.js';
import { handsWriteQueue, commitHandsFields } from '../features/hands/hands-commits.js';
import { handsRuntimeRequests, movedPreset } from '../features/hands/hands-runtime-target.js';
import { mountPanelSplitter, mountTabOverflow } from '../features/hands/hands-layout.js';
import { publishDisplay } from '../features/hands/display.tsx';
import { ANIMATION_CHOICES, currentHandsPage, updateHandsPage, PROVIDER_FIXED_TITLE, PROVIDER_SAVED_TITLE } from '../state/hands-page-store.ts';
import { HANDS_TABS } from '../features/hands/tabs.tsx';
import { rememberedTab, rememberTab } from '../features/hands/hands-tab-memory.js';
import { recorderActions } from '../features/hands/recorder.tsx';
import { rebuildReads, rebuildRunning } from '../shared/models/plugin-rebuild.ts';
import type { HandsSnapshot, HandsBadge, HandsDrawing, HandsLayerInfo, HandsLayerStack, HandsMeshStack } from '../features/hands/hands-types.ts';
import type { HandsView } from '../features/hands/hands-view.js';
import type { HandsSession } from '../features/hands/hands-session.js';
import type { HandsAdjustments } from '../features/hands/hands-adjustments.js';
import type { HandsPostprocessingEditor } from '../features/hands/hands-postprocessing.js';
// The skeleton layers as the layers tab reports them, in run order: `last` names the final one, and each layer its own state.
interface HandsLayerSet { last: string | null; smoothing?: HandsLayerInfo | null; constraints?: HandsLayerInfo | null }
type HandsPresetsMenu = ReturnType<typeof import('../features/hands/hands-presets.js').mountHandsPresets>;
// Page elements are looked up by id and their kinds vary per call site, so $ returns any rather than a cast at each use.
const $ = <E extends HTMLElement = HTMLElement>(id: string): E => document.getElementById(id) as E, key = (p: { owner: string; id: string } | null | undefined) => p ? `${p.owner}/${p.id}` : '';
mountPanelSplitter($('hands-workspace'), $('hands-splitter'));
mountTabOverflow(document.querySelector('.hands-adjustment-tabs') as HTMLElement);
let snapshot: HandsSnapshot | null = null, view: HandsView | null = null, session: HandsSession | null = null, adjustments: HandsAdjustments | null = null, disposed = false, profileKey = '', profileGeneration = 0, writes = 0, readGeneration = 0;
let sourceEdit: { base: HandsSnapshot; value: string } | null = null, sourceConflict: HandsSnapshot | null = null, sourceBusy = false, sourceReadError = false, presetsMenu: HandsPresetsMenu | null = null;
const enqueue = handsWriteQueue();
// The console (status bar) keeps the panel's jobs: a provider read while plugins rebuild may lack the one being rebuilt.
const providerReads = rebuildReads(() => rebuildRunning(document.xrbConsole?.jobs?.values() ?? []));
// The page shows once a state read has drawn it, or failed. A read that a newer one overtook draws nothing: the provider
// choices and the Transform and Display editors come only from the newer read, so a page shown earlier would lack them.
let drawn!: () => void; const firstDrawn = new Promise<void>(resolve => { drawn = resolve; });
const beginWrite = () => { writes++; profileGeneration++; readGeneration++; };
const endWrite = () => { writes--; profileGeneration++; };
// Retry stays on the toast; a conflict can be discarded separately in Setup.
function message(text = '') {
  updateHandsPage({ message: text });
  if (!text) { closeToast('hands-source'); return; }
  toast({ title: 'Skeleton provider', message: text, tone: 'err', id: 'hands-source', action: { label: 'Retry', onClick: () => currentHandsPage().on.retry() } });
}
const moved = movedPreset();
const request = handsRuntimeRequests(sendRequest);
async function sendRequest<T = HandsSnapshot>(method: string, body?: unknown, endpoint = '/api/hands'): Promise<T> {
  if (method !== 'GET' && document.xrbPanelRestarting) throw new Error('The panel is restarting');
  // Edits made here are custom values: the server never writes them into the selected preset (Save preset does).
  const sent = moved.request(endpoint, body), started = moved.epoch();
  const res = await fetch(sent.endpoint, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json', 'x-ds-preset-edit': 'custom' }, body: JSON.stringify(sent.body) } : {}) });
  const data = await res.json(); if (!res.ok) { const error: Error & { status?: number } = new Error(data.error ?? 'Hands request failed'); error.status = res.status; throw error; }
  // The first edit of a preset moved the page to Custom: every section follows it, and the presets menu drops its check.
  const edited = (body as Partial<HandsSnapshot> | null | undefined)?.presetId ?? snapshot?.presetId;
  if (method !== 'GET' && !sent.redirected && data?.presetId === 'default' && edited && edited !== 'default' && !snapshot?.runtime) { const token = moved.epoch(); if (moved.note(edited, 'default', started)) queueMicrotask(() => void followCustom(token)); }
  return moved.answer(data, sent.redirected);
}
async function followCustom(token: number) {
  // The reload reads run inside the write queue, so an action taken meanwhile waits for the editors to adopt Custom; the move stays
  // known until a preset is chosen, so an action that began on the saved preset still goes to Custom.
  await enqueue(async () => { if (!disposed && moved.epoch() === token) await reloadPreset().catch(() => {}); });
  if (disposed || moved.epoch() !== token) return;
  presetsMenu?.refresh();
}
function renderSource() {
  if (!snapshot) return;
  renderDisplayChoices();
  const selected = sourceEdit?.value ?? key(snapshot.selected);
  const missing = selected && !snapshot.providers.some((p) =>key(p) === selected);
  // Real trackers installed in the workspace and the built-in synthetic hands are offered; replay and WebXR sources
  // stay hidden unless one is already the saved choice.
  const listed = snapshot.providers.filter((p) =>p.owner.startsWith('workspace:') || key(p) === 'core/simulated' || key(p) === selected);
  const options = [null, ...listed, ...(missing ? [{ owner: selected.split('/')[0], id: selected.split('/')[1], label: `${selected} (missing)`, available: false }] : [])];
  const choices = options.map(p => p ?{ value: key(p), label: `${p.label}${p.available ? '' : ' (unavailable)'}`, disabled: !p.available } : { value: '', label: 'Choose a provider' });
  // A chosen provider missing or unavailable while plugins rebuild may only be being rebuilt: it stays chosen and reads Refreshing.
  const refreshing = !!selected && !snapshot.providers.some((p) =>key(p) === selected && p.available) && providerReads.refreshing();
  updateHandsPage({ provider: { choices, value: selected, disabled: sourceBusy || !!snapshot.runtime || refreshing, busyLabel: refreshing ? 'Refreshing' : null,
    title: snapshot.runtime ? PROVIDER_FIXED_TITLE : PROVIDER_SAVED_TITLE },
    recovery: { visible: false, discard: !!sourceConflict } });
  document.body.toggleAttribute('data-hands-runtime', !!snapshot.runtime);
  presetsMenu?.setRuntime(snapshot.runtime ? snapshot.runningApp : null);
}
async function applyViewProfile(data: HandsSnapshot, generation: number = profileGeneration) {
  // Start owns the viewport's profile before the viewport begins consuming live frames.
  const idle = () => !disposed && !(session?.active || view!.active || view!.replaying || recorder.replaying) && generation === profileGeneration;
  if (!data.profile || !view || !idle()) return;
  const next = JSON.stringify(data.profile); if (next === profileKey) return;
  try { if (await view.setProfile(data.profile, { isCurrent: idle })) profileKey = next; }
  catch (error) { message(`Saved profile; view unavailable: ${(error as Error).message}`); }
}
async function mountAdjustments(data: HandsSnapshot) {
  if (!data.profile || adjustments || disposed) return;
  const { mountHandAdjustments } = await import('../features/hands/hands-adjustments.js');
  // A refresh can mount the editor while another load awaits the same module.
  if (adjustments || disposed) return;
  adjustments = mountHandAdjustments($('hands-adjustments-root'), {
    setup: true,
    load: (presetId?: string) => request('GET', null, presetId ? `/api/hands?presetId=${encodeURIComponent(presetId)}` : '/api/hands'),
    serialize: (operation: () => Promise<HandsSnapshot>) => enqueue(async () => {
      beginWrite();
      try { const result = await operation(); if (!disposed) { snapshot = result; renderSource(); } return result; }
      finally { endWrite(); }
    }),
    apply: async body => {
      const result = await request('POST', body, '/api/hands/apply');
      snapshot = { ...snapshot, ...result }; renderSource(); await applyViewProfile(result); return result;
    },
  });
  // The Display tab starts with the same switches as the viewport's Display widget; the form draws them from the same model.
  renderDisplayChoices();
}
async function load(discard = false) {
  const read = ++readGeneration, generation = profileGeneration, epoch = adjustments?.deliveryEpoch, shown = providerReads.begin();
  try {
    const data: HandsSnapshot = await request('GET'); if (disposed || read !== readGeneration || writes) return;
    if (data.presetProblem) toast({ title: 'Hand presets', message: data.presetProblem, tone: 'err', id: 'hands-presets-state' }); else closeToast('hands-presets-state');
    if (snapshot?.presetId && data.presetId !== snapshot.presetId) {
      // A run boundary always retires its drafts. They must never leak into an idle preset or another app.
      if (snapshot.runtime || data.runtime) { moved.clear(); await reloadPreset(data); return; }
      // Another browser changed the workspace selection. Never rebase this page's drafts into that preset.
      if (!sourceEdit && !correctionBusy() && !adjustments?.dirty && !postprocessing?.dirty && !postprocessing?.saving) { moved.adopt(data.presetId); await reloadPreset(data); }
      return;
    }
    const drawingChanged = data.runtime && JSON.stringify(snapshot?.drawing) !== JSON.stringify(data.drawing);
    snapshot = data; shown();
    if (drawingChanged) refreshDrawing(data);
    if (sourceReadError && !sourceEdit) { sourceReadError = false; message(); }
    renderSource();
    await mountAdjustments(data); if (disposed || read !== readGeneration) return;
    adjustments?.refresh(data, { discard });
    adjustments?.updateDelivery(data.delivery, data.deliveryState, data.revision, epoch);
    await applyViewProfile(data, generation);
    drawn();
  } catch (error) { if (read === readGeneration) drawn(); if (isPanelUnavailable(error)) return; if (!disposed && read === readGeneration && !sourceEdit) { sourceReadError = true; message((error as Error).message); updateHandsPage({ recovery: { ...currentHandsPage().recovery, visible: true } }); } }
}
async function saveSource(review = false) {
  if (!sourceEdit || sourceBusy) return;
  if (review && sourceConflict) sourceEdit.base = sourceConflict;
  const edit = sourceEdit; sourceBusy = true; message(); renderSource();
  try {
    const result = await enqueue(async () => {
      beginWrite();
      try {
        return await commitHandsFields({ base: edit.base, changes: { selected: edit.value }, load: () => request('GET', null, edit.base.presetId ? `/api/hands?presetId=${encodeURIComponent(edit.base.presetId)}` : '/api/hands'), read: (data: HandsSnapshot) => key(data.selected),
          save: (current: HandsSnapshot, changes: { selected: string }) => request('PUT', { presetId: edit.base.presetId, provider: changes.selected ? { owner: changes.selected.split('/')[0], id: changes.selected.split('/')[1] } : null, revision: current.revision, registryRevision: current.registryRevision }) });
      } finally { endWrite(); }
    });
    if (disposed) return;
    snapshot = result; sourceEdit = sourceConflict = null; message();
  } catch (error) {
    if (disposed) return;
    const failure = error as Error & { current?: HandsSnapshot | null }; const conflict: HandsSnapshot | null = failure.current ?? null; sourceConflict = conflict;
    const saved = conflict ? conflict.providers.find(p => key(p) === key(conflict.selected))?.label ?? (key(conflict.selected) || 'No provider') : '';
    message(conflict ?`Changed elsewhere. Saved: ${saved}. Retry your choice or use saved.` : `Couldn't save provider. ${failure.message.replace(/;?\s*reload before (saving|applying)/ig, '')}`);
  } finally { sourceBusy = false; if (!disposed) { renderSource(); void load(); } }
}
// A choice in the source form comes back through the page model's callbacks; the page draws every control from the model.
const sourceCallbacks = {
  provider(value: string) {
    if (!snapshot || sourceBusy || snapshot.runtime) return;
    if (value && !snapshot.providers.some((p) =>key(p) === value && p.available)) { renderSource(); return; }
    sourceEdit = { base: snapshot, value }; sourceConflict = null; void saveSource();
  },
  retry() { if (sourceEdit) void saveSource(true); else { message(); void load(); } },
  discard() { sourceEdit = sourceConflict = null; message(); void load(); },
};
const savedTab = rememberedTab();
updateHandsPage({
  tab: HANDS_TABS.some(tab => tab.key === savedTab) ? savedTab : currentHandsPage().tab,
  on: { ...currentHandsPage().on, ...sourceCallbacks,
    selectTab(tab: string) { rememberTab(tab); if (adjustments) adjustments.closeMenus(); else closeColorPopover(); updateHandsPage({ tab }); },
    resetView: () => view?.resetView(),
    view(value: string) { updateHandsPage({ view: value }); view?.setViewOptions(JSON.parse(value)); },
    animation(value: string) { updateHandsPage({ animation: { ...currentHandsPage().animation, value } }); } },
});
const navigation = mountToolNavigation($('hands-menu-button'), $('hands-menu'), { origin: location.origin, current: 'hands' });
// Object shape and grid color are viewer preferences, remembered in this browser only.
const stored = (key: string) => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
const store = (key: string, value: string) => { if (snapshot?.runtime) return; try { localStorage.setItem(key, value); } catch { /* Storage may be blocked. */ } };
let refreshMeshStyle = (_style?: { color: string; brightness: number }) => {};
function refreshDrawing(data: HandsSnapshot) {
  const drawing = data.runtime ? data.drawing : null;
  $<HTMLInputElement>('hands-display-options').value = drawing ? JSON.stringify(['skeleton', 'mesh'].filter(k => drawing[k as 'skeleton' | 'mesh'])) : stored('xrb.hands.display') || '["skeleton","mesh"]';
  drawnByApp = appDrawing();
  // The mesh colour belongs to the preset (its appearance), so a running app shows the same skin as this page.
  const appearance = { ...data.appearanceDefaults, ...data.profile?.appearance };
  const linear = appearance.meshColorLinear ?? [.807, .473, .305];
  const color = '#' + linear.map((v: number) => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
  applyDisplay(); renderDisplayChoices(); refreshMeshStyle(drawing?.meshStyle ?? { color, brightness: appearance.meshBrightness ?? 1 });
}
let pendingDrawing: { presetId: string; drawing: Partial<HandsDrawing> } | null = null, drawingFlush: Promise<void> | null = null;
function tuneDrawing(drawing: Partial<HandsDrawing>) {
  const presetId = snapshot?.runtime ? snapshot.presetId : null;
  if (!presetId) return;
  pendingDrawing = { presetId, drawing: { ...(pendingDrawing?.presetId === presetId ? pendingDrawing.drawing : {}), ...drawing } };
  if (drawingFlush) return;
  drawingFlush = enqueue(async () => {
    beginWrite();
    try {
      while (pendingDrawing && !disposed) {
        const next = pendingDrawing; pendingDrawing = null;
        if (snapshot?.presetId !== next.presetId) continue;
        try {
          const result = await request('POST', next, '/api/hands/drawing');
          if (!disposed && snapshot?.presetId === next.presetId) {
            snapshot = { ...snapshot, ...result };
            if (result.deliveryState === 'failed') throw new Error(result.delivery as string);
            closeToast('hands-live-drawing');
          }
        } catch (error) { if (!disposed && snapshot?.presetId === next.presetId) toast({ title: 'Live hand drawing', message: (error as Error).message, tone: 'err', id: 'hands-live-drawing' }); }
      }
    } finally { endWrite(); drawingFlush = null; }
  });
}
function mountViewPreferences() {
  const page = currentHandsPage;
  const objectValue = ['cube', 'sphere', 'suzanne'].includes(stored('xrb.hands.object')) ? stored('xrb.hands.object') : 'cube';
  const savedOpacity = Number.parseFloat(stored('xrb.hands.gridOpacity'));
  let gridColor = /^#[0-9a-f]{6}$/i.test(stored('xrb.hands.gridColor')) ? stored('xrb.hands.gridColor') : '#ffffff';
  let gridOpacity = Number.isFinite(savedOpacity) ? Math.min(1, Math.max(0, savedOpacity)) : .1;
  // Object position (mm, panel space; default the screen centre 0, 0, 0).
  const position: { x: number; y: number; z: number } & Record<string, number> = { x: 0, y: 0, z: 0 };
  try { const saved = JSON.parse(stored('xrb.hands.objectPosition') || 'null'); if (saved) for (const axis of ['x', 'y', 'z']) if (Number.isFinite(saved[axis])) position[axis] = Math.min(300, Math.max(-300, saved[axis])); } catch { /* Defaults stay. */ }
  const applyGrid = () => { updateHandsPage({ grid: { opacity: gridOpacity, color: gridColor } }); view?.setGrid({ color: gridColor, opacity: gridOpacity }); };
  const applyPosition = () => { updateHandsPage({ position: { ...position } }); view?.setObjectPosition(position.x / 1000, position.y / 1000, position.z / 1000); };
  // A field the person is still typing in (empty or just a sign) keeps what they typed; only a finite number changes the view.
  updateHandsPage({ object: { ...page().object, value: objectValue }, on: { ...page().on,
    object(value) { updateHandsPage({ object: { ...page().object, value } }); store('xrb.hands.object', value); void view?.setObject(value); },
    gridOpacity(value) {
      if (!Number.isFinite(value)) { updateHandsPage({ grid: { ...page().grid, opacity: '' } }); return; }
      gridOpacity = Math.min(1, Math.max(0, value)); applyGrid(); store('xrb.hands.gridOpacity', String(gridOpacity));
    },
    position(axis, value) {
      if (!Number.isFinite(value)) { updateHandsPage({ position: { ...page().position, [axis]: '' } }); return; }
      position[axis] = Math.min(300, Math.max(-300, value)); applyPosition(); store('xrb.hands.objectPosition', JSON.stringify(position));
    },
    gridColor(swatch) {
      const owner = snapshot?.presetId;
      openColorPopover(swatch, { value: gridColor,
        onInput: color => { if (snapshot?.presetId !== owner) return; gridColor = color; applyGrid(); },
        onClose: color => { if (snapshot?.presetId !== owner) return; gridColor = color; store('xrb.hands.gridColor', color); applyGrid(); } });
    } } });
  void view?.setObject(objectValue);
  applyGrid();
  applyPosition();
  installNumberSteppers($('hands-setup'));
  // Mesh color (Post-process layer card): the preset's mesh colour and brightness (1 = as chosen, up to 2). Edits go
  // through the adjustments form, so they are saved with the preset and reach a running app like any other appearance.
  // The card is the layer editor's: the page gives it its handlers and publishes the colour and brightness it shows.
  {
    let meshColor = '#e8b796', meshLight = 1;
    const commitMesh = (commit?: boolean) => { if (!document.xrbPanelRestarting) adjustments?.setMeshAppearance({ color: meshColor, brightness: meshLight }, commit); };
    // While an app runs, a live drawing update previews every step at once; the preset is saved when the edit ends.
    const applyMesh = (tune = false, force = false) => { postprocessing.setAppearance({ color: meshColor, brightness: String(meshLight) }, force); view?.setMeshStyle?.({ color: meshColor, brightness: meshLight }); if (tune) tuneDrawing({ meshStyle: { color: meshColor, brightness: meshLight } }); };
    refreshMeshStyle = (style?: { color: string; brightness: number }) => { meshColor = style?.color ?? meshColor; meshLight = style?.brightness ?? meshLight; applyMesh(); };
    const setMeshLight = (value: string, commit?: boolean) => { if (document.xrbPanelRestarting) { applyMesh(false, true); return; } const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; meshLight = Math.min(2, Math.max(0, next)); applyMesh(true); commitMesh(commit); };
    postprocessing.setHost({
      brightness: setMeshLight,
      swatch: (button: HTMLElement) => {
        const owner = snapshot?.presetId;
        // The popover keeps the colour typed during a reload; once the panel is back, closing must not save it unless a fresh colour was chosen since.
        let discarded = false;
        openColorPopover(button, { value: meshColor, paused: () => !!document.xrbPanelRestarting,
          onInput: color => { discarded = !!document.xrbPanelRestarting; if (discarded || snapshot?.presetId !== owner) return; meshColor = color; applyMesh(true); commitMesh(false); },
          onClose: color => { if (discarded || snapshot?.presetId !== owner || document.xrbPanelRestarting) return; meshColor = color; applyMesh(true); commitMesh(true); } });
      },
    });
    applyMesh(false);
  }
  // Each skeleton layer's swatch, in its card's header, sets that layer's colour.
  for (const [slot, editor] of [['smoothing', correction], ['constraints', constraints]] as const) {
    const paint = () => { editor.setSwatch(layerColors[slot]); applyLayerColors(); };
    editor.setHost({ swatch: (button: HTMLElement) => openColorPopover(button, { value: layerColors[slot],
      onInput: color => { layerColors[slot] = color; paint(); },
      onClose: color => { layerColors[slot] = color; try { localStorage.setItem(layerColorKey(slot), color); } catch { /* Storage may be blocked. */ } paint(); } }) });
    paint();
  }
}
// A page cannot open Chrome's own pages; the panel opens its policy page as a new Chrome tab.
const openChromePolicies = async () => {
  const response = await fetch('/api/browser/chrome-policy', { method: 'POST' }).catch(() => null);
  if (!response?.ok) toast({ title: 'Could not open Chrome policies', message: (await response?.json().catch(() => ({})))?.error ?? '', tone: 'err' });
};
const disposeShell = mountHandsShell({ setHost: (...args) => view?.setHost(...args),
  // Chrome opens a window fullscreen only on a click inside it, unless its policy allows this panel: one menu item adds
  // the panel to that policy and opens chrome://policy, where Reload policies applies it.
  autoFullscreen: {
    label: 'Fullscreen without a click',
    status: async () => (await fetch('/api/browser/auto-fullscreen', { cache: 'no-store' })).json(),
    async allow() {
      const response = await fetch('/api/browser/auto-fullscreen', { method: 'POST' }), body = await response.json().catch(() => ({}));
      if (!response.ok) { toast({ title: 'Could not change the Chrome policy', message: body.error ?? '', tone: 'err' }); throw new Error(body.error); }
      toast({ title: 'Added to Chrome policy', message: 'The 3D view now opens fullscreen without a click.', action: { label: 'Open Chrome policies', onClick: openChromePolicies } });
      return body;
    },
    async disallow() {
      const response = await fetch('/api/browser/auto-fullscreen', { method: 'DELETE' }), body = await response.json().catch(() => ({}));
      if (!response.ok) { toast({ title: 'Could not change the Chrome policy', message: body.error ?? '', tone: 'err' }); throw new Error(body.error); }
      toast({ title: 'Removed from Chrome policy', message: 'The 3D view needs a click to go fullscreen again.', action: { label: 'Open Chrome policies', onClick: openChromePolicies } });
      return body;
    },
  } });
// Display (viewer toolbar): show or hide the skeleton and the active mesh layer in the view only; remembered per browser.
const displayValue = (): string[] => { try { return JSON.parse($<HTMLInputElement>('hands-display-options').value); } catch { return ['skeleton', 'mesh']; } };
// Only the skeleton and mesh choices are the app's drawing; raw and Joint axes are viewer-only, so a toggle that leaves these two alone writes nothing.
const appDrawing = () => { const value = displayValue(); return JSON.stringify([value.includes('skeleton'), value.includes('mesh')]); };
let drawnByApp: string | null = null;
try { const saved = JSON.parse(stored('xrb.hands.display') || 'null'); if (Array.isArray(saved)) $<HTMLInputElement>('hands-display-options').value = JSON.stringify(saved); } catch {}
drawnByApp = appDrawing();
const applyDisplay = () => { const value = displayValue(); view?.setDisplay?.({ skeleton: value.includes('skeleton'), mesh: value.includes('mesh'), raw: value.includes('raw'), layer: !!displayFirst && value.includes('layer'), axes: displayAxes && value.includes('axes') }); };
$<HTMLInputElement>('hands-display-options').addEventListener('change', () => { store('xrb.hands.display', $<HTMLInputElement>('hands-display-options').value); applyDisplay(); renderDisplayChoices(); const drawing = appDrawing(); if (drawing === drawnByApp) return; drawnByApp = drawing; const value = displayValue(); tuneDrawing({ skeleton: value.includes('skeleton'), mesh: value.includes('mesh') }); });
let displayLayer: HandsLayerInfo | null | undefined, displayAxes = false, displayCorrection: HandsLayerInfo | null = null, displayFirst: HandsLayerInfo | null = null, displayActivity: HandsBadge | null = null, displayTracking: HandsBadge | null = null;
// Each skeleton layer's colour is a viewer preference (this browser only) that tells its skeleton apart from the provider's own,
// which keeps the preset's colours, and from the other layer's. Apps draw only the final skeleton, in preset colours.
const layerColors = Object.fromEntries(Object.entries(LAYER_COLORS).map(([slot, color]) => [slot, stored(layerColorKey(slot)) || color]));
let layerOrder: { last: string | null; first: string | null } = { last: null, first: null };
const colorOf = (slot: string | null) => slot ? layerColors[slot] : undefined;
const applyLayerColors = () => view?.setLayerColors?.({ last: colorOf(layerOrder.last), first: colorOf(layerOrder.first) });
/** "SOMA hand mesh" -> "SOMA": the group heading already says Hand mesh. */
/** The selected skeleton provider's name for the Skeleton group, or a plain Skeleton before one is known. */
const skeletonName = () => snapshot?.providers?.find((p) =>key(p) === key(snapshot?.selected))?.label ?? 'Skeleton';
const toggleDisplay = (choice: string, on?: boolean) => {
  const next = displayValue().filter((item: string) => item !== choice); if (on) next.push(choice);
  $<HTMLInputElement>('hands-display-options').value = JSON.stringify(next); $<HTMLInputElement>('hands-display-options').dispatchEvent(new Event('change'));
};
// Collapsing the Display card is remembered per browser.
let displayCollapsed = stored('xrb.hands.displayCollapsed') === '1';
const setDisplayCollapsed = (collapsed: boolean) => { displayCollapsed = collapsed; store('xrb.hands.displayCollapsed', collapsed ? '1' : '0'); renderDisplayChoices(); };
/** What the Display widget and the Display tab's checkboxes show (features/hands/display.tsx draws it). */
const renderDisplayChoices = () => {
  // Skeleton, then the added hand mesh layer (short name, then its state badge); no group headings.
  // A layer whose prerequisites are not installed cannot draw anything: its choice is shown disabled and unchecked.
  const value = displayValue();
  // Managed runs use the host report; the standalone page still owns its own acquisition status.
  const tracking = snapshot?.runtime ? (snapshot.handState === 'running' ? { text: 'Running', tone: 'ok' } : null) : displayTracking;
  // The one Skeleton row draws the final skeleton, after every layer that is on; the layers' own input skeletons are the cards' Input skeleton boxes.
  const choice = (key: string, label: string, ready: boolean, badge: HandsBadge | null, fullName = label) => ({ key, label, ready, fullName, badge });
  const chain = [displayFirst?.label, displayCorrection?.label].filter(Boolean).join(' and ');
  const choices = [choice('skeleton', 'Skeleton', true, tracking, chain ? `${skeletonName()} after ${chain}` : skeletonName()),
    ...(displayLayer ? [choice('mesh', handMeshDisplayName(displayLayer.label), displayLayer.ready, displayActivity, handMeshDisplayName(displayLayer.label))] : [])];
  publishDisplay({ value, choices, toggle: toggleDisplay, collapsed: displayCollapsed, setCollapsed: setDisplayCollapsed });
  // The skeleton's options apply only while it is displayed.
  adjustments?.setSkeletonOptionsEnabled(value.includes('skeleton'));
  renderJointAxes(); renderInputSkeletons();
};
// Each skeleton layer card's Input skeleton box: the first layer that is on shows what the tracker gives it ('raw'), the next one what the first layer gives it ('layer').
const inputKey = (slot: string) => slot === layerOrder.first || !layerOrder.first ? 'raw' : 'layer';
const renderInputSkeletons = () => {
  const value = displayValue(), { first, last } = layerOrder;
  for (const [slot, editor] of [['smoothing', correction], ['constraints', constraints]] as const) {
    const on = slot === first || slot === last, key = inputKey(slot);
    editor?.setInput({ shown: true, checked: on && value.includes(key), disabled: !on, tooltip: on ? `What ${key === 'raw' ? skeletonName() : displayFirst?.label} gives this layer, in this preview only` : 'Shown while this layer is on' });
  }
};
// Joint axes sits in the Constraints card's Show row, not in Display, but is kept with the Display choices in this browser.
// It can be turned on only while Constraints is the last layer that is on: only then are its joint frames the final joints'.
let jointAxesEditor: HandsPostprocessingEditor | null = null, correction!: HandsPostprocessingEditor, constraints!: HandsPostprocessingEditor, postprocessing!: HandsPostprocessingEditor;
const renderJointAxes = () => {
  if (!jointAxesEditor) return;
  jointAxesEditor.setAxes({ checked: displayValue().includes('axes'), disabled: !displayAxes,
    tooltip: displayAxes ? 'Each joint\'s frame, in this preview only' : 'Shown while Constraints is the last layer that is on' });
};
const showLayer = (layer: HandsLayerInfo | null) => {
  if (layer?.label === displayLayer?.label && layer?.ready === displayLayer?.ready) return; displayLayer = layer;
  renderDisplayChoices();
};
renderDisplayChoices();
const correctionRequest = async (method: string, body: unknown, suffix = ''): Promise<HandsLayerStack> => {
  const result = await request<HandsLayerStack>(method, body, `/api/hands/correction${suffix}`);
  if (method !== 'GET' && session?.active) await session.refreshProfile();
  return result;
};
// The Layers tab (filters and hand meshes behind one Add layer picker) is the shared module the Apps dialog mounts too.
// Its tab carries an amber dot while a layer waits for its prerequisites, seen from every other tab too.
/** A skeleton layer's card has an edit or a save in flight. */
const correctionBusy = () => [correction, constraints].some(editor => editor?.dirty || editor?.saving);
({ correction, constraints, mesh: postprocessing } = mountHandLayers($('hands-post-panel'), { onNeedsSetup: (needs: boolean) => updateHandsPage({ dots: { ...currentHandsPage().dots, post: needs ? { dot: 'warning', label: 'Needs setup' } : undefined } }), correction: {
  // The corrected skeleton's row is named by the last enabled skeleton layer in run order and the row before it by the first,
  // while both are on. Joint axes follows whether Constraints is that last layer.
  onLayer: (layer: HandsLayerInfo | null, layers: HandsLayerSet) => {
    const last = layers?.last ?? null, other = last === 'constraints' ? 'smoothing' : 'constraints', first = last && layers[other] ? other : null;
    layerOrder = { last, first }; applyLayerColors(); renderInputSkeletons();
    const firstLayer = first ? layers[first] ?? null : null, axes = last === 'constraints';
    if (JSON.stringify([layer, firstLayer]) === JSON.stringify([displayCorrection, displayFirst]) && axes === displayAxes) return;
    displayCorrection = layer; displayFirst = firstLayer; displayAxes = axes; applyDisplay(); renderDisplayChoices();
  },
  load: (presetId?: string) => correctionRequest('GET', null, presetId ? `?presetId=${encodeURIComponent(presetId)}` : ''),
  save: (body: unknown) => correctionRequest('PUT', body), retry: (body: unknown) => correctionRequest('POST', body, '/retry'),
  serialize: (operation: () => Promise<unknown>) => enqueue(async () => { beginWrite(); try { return await operation(); } finally { endWrite(); } }),
}, mesh: {
  load: (presetId?: string) => request<HandsMeshStack>('GET', null, presetId ? `/api/hands/postprocessing?presetId=${encodeURIComponent(presetId)}` : '/api/hands/postprocessing'),
  save: (body: unknown) => request('PUT', body, '/api/hands/postprocessing'),
  retry: (body: unknown) => request('POST', body, '/api/hands/postprocessing/retry'),
  onLayer: showLayer,
  // The layer's preparing/starting/failed state shows after its name in the viewport's Display box.
  onActivity: (activity: HandsBadge | null) => { if (activity?.text === displayActivity?.text && activity?.tone === displayActivity?.tone) return; displayActivity = activity; renderDisplayChoices(); },
  serialize: (operation: () => Promise<unknown>) => enqueue(async () => {
    beginWrite();
    try { return await operation(); } finally { endWrite(); }
  }),
}, jointAxes: true }));
constraints.setHost({ axes: (checked: boolean) => toggleDisplay('axes', checked), input: (checked: boolean) => toggleDisplay(inputKey('constraints'), checked) });
correction.setHost({ input: (checked: boolean) => toggleDisplay(inputKey('smoothing'), checked) });
renderInputSkeletons();
jointAxesEditor = constraints;
renderJointAxes();
// Only the newest reload applies: one overtaken while its reads were out (a passive selection, a follow of Custom) must not render over it.
let reloadGeneration = 0, latestReload: Promise<unknown> | null = null;
function reloadPreset(data: HandsSnapshot | null = null) {
  const mine = ++reloadGeneration;
  const reload = (async () => {
    const next: HandsSnapshot = data ?? await request('GET');
    const mesh = await request<HandsMeshStack>('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(next.presetId)}`);
    const correctionData = await correctionRequest('GET', null, `?presetId=${encodeURIComponent(next.presetId)}`);
    // A caller ending a preset switch must also wait for the newer reload that superseded its own.
    if (mine !== reloadGeneration) return latestReload;
    if (disposed) return;
    correction.refresh(correctionData, { discard: true }); constraints.refresh(correctionData, { discard: true });
    snapshot = next; sourceEdit = sourceConflict = null; profileKey = '';
    renderSource(); adjustments?.refresh(next, { discard: true }); postprocessing.refresh(mesh, { discard: true });
    closeColorPopover(); refreshDrawing(next);
    await applyViewProfile(next);
  })();
  latestReload = reload;
  return reload;
}
async function resetPreset() {
  if (!adjustments?.presetReady || snapshot?.runtime || document.xrbPanelRestarting) return;
  beginWrite();
  try {
    await adjustments.applyPreset(adjustments.presetDefaults());
    if (adjustments.dirty) return;
    for (const editor of [postprocessing, correction, constraints]) {
      // A section's first save can copy the named preset into Custom. Let its queued reload rebind the next editor before staging defaults.
      await enqueue(async () => {});
      if (disposed || document.xrbPanelRestarting) return;
      if (editor.presetReady) await editor.applyPreset(editor.presetDefaults());
    }
    await enqueue(async () => {});
  } finally { endWrite(); }
}
const endSwitch = () => { document.xrbHandsSwitching = false; };
// One presets menu for Setup, Transform, Display and Mesh, at the end of the side panel's tab bar.
{ const { mountHandsPresets } = await import('../features/hands/hands-presets.js');
  const tabBar = document.querySelector<HTMLElement>('.hands-adjustment-tabs');
  if (tabBar) presetsMenu = mountHandsPresets(tabBar, { reset: resetPreset, canImport: async () => !(await sendRequest('GET', null, '/api/hands/runtime')).presetId,
    onSwitch: () => { document.xrbHandsSwitching = true; return endSwitch; },
    onSelected: () => { moved.clear(); return enqueue(async () => { try { if (!disposed) await reloadPreset(); } finally { endSwitch(); } }); }, beforeChange: async () => {
    if (snapshot?.runtime) throw new Error('Stop the app before editing workspace presets.');
    await enqueue(async () => {});
    if (correctionBusy() || sourceBusy || adjustments?.dirty || postprocessing?.dirty || postprocessing?.saving) throw new Error('Finish saving the current preset before switching.');
  } }); }
// The viewer's own side of the mesh stream: whether it got the stream address and whether its connection works.
{ let lastMesh = '';
  setInterval(() => {
    if (document.body.dataset.handsSession !== 'live' || !view) { lastMesh = ''; return; }
    const status = view.meshStatus ?? 'None', error = view.meshConnectError;
    const text = status === 'None' ? 'No mesh stream address from the session yet' : error ? `Could not connect to the mesh stream: ${error}` : status;
    if (text !== lastMesh) { lastMesh = text; handsActivity(text, { subject: 'Mesh', level: /fallback|unavailable|refused|failed/i.test(text) ? 'warn' : 'info' }); }
  }, 1000); }
window.xrbRateTone = headerRateTone;
try {
  const { createHandsView } = await import('../features/hands/hands-view.js');
  view = createHandsView({ canvas: $('hands-canvas'), viewport: $('hands-viewport'),
    // The view is ready once it renders; its rate is shown only while a hand session runs.
    onMetrics: metrics => { document.body.dataset.handsView = 'ready'; const render = document.body.dataset.handsSession === 'live' ? headerRateText(metrics.renderFps) : IDLE_RATE; if ($('hands-render-fps').textContent !== render) $('hands-render-fps').textContent = render; headerRateTone($('hands-render-fps'), render, 55, 40);
      const tip = `Rendering\n${render === IDLE_RATE ? 'No frames yet' : `${(1000 / metrics.renderFps).toFixed(1)} ms per frame`}`; const stat = $('hands-render-fps').parentElement!; if (stat.dataset.tooltip !== tip) stat.dataset.tooltip = tip; },
    onStatus: status => {
      if (status.phase === 'idle') { profileKey = ''; $('hands-tracking-fps').textContent = IDLE_RATE; }
    },
  });
  // Grid and axes follow the View menu from the first frame; the object starts hidden.
  view.setViewOptions(JSON.parse(currentHandsPage().view));
  applyDisplay();
  mountViewPreferences();
} catch (error) { updateHandsPage({ viewError: `3D view unavailable: ${(error as Error).message}` }); }
// Retained integration API only: no recorder nodes or legacy tools enter the simplified page.
const recorder = mountProviderRecorder({ actions: recorderActions(), status: document.createElement('p'), view,
  restoreProfile: async () => { profileKey = ''; const generation = profileGeneration; try { await applyViewProfile(await request('GET'), generation); } catch (error) { message((error as Error).message); } } });
const { createHandsSession } = await import('../features/hands/hands-session.js');
const { createProviderFormat } = await import('../features/hands/hands-provider-format.js');
const { decodeMessage } = await import('/sdk/protocol.js');
const { handProfile } = await import('/sdk/hand-profile.js');
session = createHandsSession({ view, replaying: () => recorder.replaying, decode: decodeMessage });
const recordingFormat = createProviderFormat({ decode: decodeMessage, normalize: handProfile });
const { mountHandsLiveControls } = await import('../features/hands/hands-live-controls.js');
const liveControls = mountHandsLiveControls({ session, view, load: () => request('GET'),
  page: { animationValues: ANIMATION_CHOICES.map(choice => choice.value), openSetup: () => currentHandsPage().on.selectTab('setup'),
    patchAnimation(patch: Partial<ReturnType<typeof currentHandsPage>['animation']>) { const shown = currentHandsPage().animation; if (Object.entries(patch).some(([name, value]) => shown[name as keyof typeof shown] !== value)) updateHandsPage({ animation: { ...shown, ...patch } }); } },
  onTracking: (tracking: HandsBadge | null) => { if (tracking?.text === displayTracking?.text && tracking?.tone === displayTracking?.tone) return; displayTracking = tracking; renderDisplayChoices(); } });
export const handsPage = { get view() { return view; }, get snapshot() { return snapshot; }, recorder, session, recordingFormat, request };
// A newer read retires an older one, so a poll must never start while a read is still in flight: when the read takes
// longer than the interval, every answer would be discarded and the page would never receive its data.
let reading = 0;
const pollLoad = () => { reading++; return load().finally(() => { reading--; }); };
const deliveryTimer = setInterval(() => { if (!writes && !reading) void pollLoad(); }, 1000);
// A page the browser loaded out of sight (shared/prerender.js) opens its event stream only once shown: until then it
// reads, but listens to nothing and holds no connection.
let events: EventSource | null = null;
const loadedHidden = document.prerendering;
document.xrbConsole?.configure({ sourcePreset: ['hands'] });
void whenShown().then(() => {
  if (disposed) return;
  events = new EventSource('/api/events');
  listenForToasts(events);
  // The console (status bar) shares this page's event stream, and opens on Hands lines here (see console.ts sourcePreset).
  document.xrbConsole?.useEvents(events);
  events.addEventListener('hands-changed', () => { profileGeneration++; void session.refreshProfile().catch(() => {}); void load(); presetsMenu?.refresh(); });
  events.addEventListener('plugins-changed', () => { void load(); });
  events.addEventListener('run', () => { void load(); });
  // What the page read while hidden may be older than the change that sent the person here.
  if (loadedHidden && !reading) void pollLoad();
});
addEventListener('beforeunload', event => { if (sourceEdit || sourceBusy) { event.preventDefault(); event.returnValue = ''; } });
// Opened from an app's Settings (gear beside Hands): edit that app's preset. The choice becomes the Hands selection
// once, then the address loses the parameter so a reload does not switch again.
{
  const wanted = new URLSearchParams(location.search).get('preset');
  if (wanted && /^[a-zA-Z0-9-]{1,80}$/.test(wanted)) {
    try {
      const list: { selected: string; revision: string; presets?: { id: string }[] } = await (await fetch('/api/hands/presets', { cache: 'no-store' })).json();
      if (list.selected !== wanted && list.presets?.some(p => p.id === wanted))
        await fetch('/api/hands/presets/selected', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: wanted, revision: list.revision }) });
    } catch { /* the page still opens on the current selection */ }
    const url = new URL(location.href); url.searchParams.delete('preset'); history.replaceState(null, '', url);
  }
}
// Smoothing's card shows what the layer measures while the preview runs; dashes until it has a reading.
const readoutText = (value: number | null | undefined, digits = 1) => value === null || value === undefined ? '–' : `${value.toFixed(digits)} mm`;
const readoutTimer = setInterval(() => {
  const live = view?.active && !view.replaying ? view.correctionReadouts : null;
  correction?.setChrome({ readouts: [
    { id: 'noise', label: 'Tracker noise', value: readoutText(live?.noiseMm) }, { id: 'jitter', label: 'Drawn jitter', value: readoutText(live?.jitterMm) },
    { id: 'lag', label: 'Lag', value: readoutText(live?.lagMm, 0) }] });
}, 500);
addEventListener('pagehide', () => { disposed = true; clearInterval(readoutTimer); readGeneration++; clearInterval(deliveryTimer); events?.close(); liveControls.dispose(); session.dispose(); recorder.dispose(); adjustments?.dispose(); correction.dispose(); constraints.dispose(); postprocessing.dispose(); presetsMenu?.dispose(); navigation?.(); disposeShell(); view?.dispose(); }, { once: true });
void pollLoad();
await firstDrawn;
void pageLoading!.finish();
