import { pageLoading } from './page-loading.js';
import { handsActivity } from './hands-activity.js';
import { toast, closeToast, listenForToasts } from './toast.js';
import { mountToolNavigation, isPanelUnavailable } from './navigation.js';
import { openColorPopover, closeColorPopover, installNumberSteppers, refreshDropdown } from './design-system.js';
import { mountHandsShell } from './hands-shell.js';
import { mountProviderRecorder } from './hands-recorder.js';
import { mountHandsPostprocessing } from './hands-postprocessing.js';
import { handsWriteQueue, commitHandsFields } from './hands-commits.js';
import { handsRuntimeRequests } from './hands-runtime-target.js';
import { mountPanelSplitter, mountTabOverflow } from './hands-layout.js';
const $ = id => document.getElementById(id), key = p => p ? `${p.owner}/${p.id}` : '';
// Same key as HANDS_TAB_KEY in hands-adjustments.js (loaded later): show the remembered tab from the first paint.
try {
  const saved = localStorage.getItem('xrb.hands.tab');
  if (saved && saved !== 'setup' && document.querySelector(`.hands-adjustment-tabs [data-tab="${saved}"]`)) {
    for (const tab of document.querySelectorAll('.hands-adjustment-tabs [data-tab]')) { const on = tab.dataset.tab === saved; tab.setAttribute('aria-selected', String(on)); tab.tabIndex = on ? 0 : -1; }
    $('hands-setup').hidden = true;
    const panel = document.querySelector(`[data-tab-panel="${saved}"]`); if (panel) panel.hidden = false;
    const action = document.querySelector(`[data-tab-action="${saved}"]`); if (action) action.hidden = false;
  }
} catch { /* Storage may be blocked; Setup stays first. */ }
mountPanelSplitter($('hands-workspace'), $('hands-splitter'));
mountTabOverflow(document.querySelector('.hands-adjustment-tabs'));
let snapshot = null, view = null, adjustments = null, disposed = false, profileKey = '', profileGeneration = 0, writes = 0, readGeneration = 0;
let sourceEdit = null, sourceConflict = null, sourceBusy = false, sourceReadError = false, presetsMenu = null;
const enqueue = handsWriteQueue();
const beginWrite = () => { writes++; profileGeneration++; readGeneration++; };
const endWrite = () => { writes--; profileGeneration++; };
// Provider save/read problems are toasts with their recovery actions; the inline line stays hidden.
function message(text = '') {
  $('hands-message').textContent = text; $('hands-message').hidden = true;
  if (!text) { closeToast('hands-source'); return; }
  toast({ title: 'Skeleton provider', message: text, tone: 'err', id: 'hands-source', actions: [
    { label: 'Retry', onClick: () => $('hands-source-retry').click() },
    ...(sourceConflict ? [{ label: 'Use saved', onClick: () => $('hands-source-discard').click() }] : [])] });
}
const request = handsRuntimeRequests(sendRequest);
async function sendRequest(method, body, endpoint = '/api/hands') {
  const res = await fetch(endpoint, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await res.json(); if (!res.ok) { const error = new Error(data.error ?? 'Hands request failed'); error.status = res.status; throw error; } return data;
}
function renderSource() {
  if (!snapshot) return;
  renderDisplayChoices();
  const select = $('hands-provider'), selected = sourceEdit?.value ?? key(snapshot.selected);
  const missing = selected && !snapshot.providers.some(p => key(p) === selected);
  // Real trackers installed in the workspace and the built-in synthetic hands are offered; replay and WebXR sources
  // stay hidden unless one is already the saved choice.
  const listed = snapshot.providers.filter(p => p.owner.startsWith('workspace:') || key(p) === 'core/simulated' || key(p) === selected);
  const options = [null, ...listed, ...(missing ? [{ owner: selected.split('/')[0], id: selected.split('/')[1], label: `${selected} (missing)`, available: false }] : [])];
  const signature = JSON.stringify(options);
  if (select.dataset.options !== signature) {
    select.replaceChildren();
    for (const p of options) {
      const option = document.createElement('option'); option.value = key(p);
      option.textContent = p ? `${p.label}${p.available ? '' : ' (unavailable)'}` : 'Choose a provider';
      option.disabled = !!p && !p.available; select.append(option);
    }
    select.dataset.options = signature;
  }
  select.value = selected; select.disabled = sourceBusy || snapshot.runtime;
  select.title = snapshot.runtime ? 'The running source is fixed. Stop the app before choosing another provider.' : '';
  document.body.toggleAttribute('data-hands-runtime', !!snapshot.runtime);
  presetsMenu?.setRuntime(snapshot.runtime ? snapshot.runningApp : null);
  $('hands-source-recovery').hidden = true; // Recovery actions live in the toast.
  $('hands-source-discard').hidden = !sourceConflict;
}
async function applyViewProfile(data, generation = profileGeneration) {
  if (!data.profile || !view || view.active || view.replaying || recorder.replaying || generation !== profileGeneration) return;
  const next = JSON.stringify(data.profile); if (next === profileKey) return;
  try { if (await view.setProfile(data.profile, { isCurrent: () => !disposed && !view.active && !view.replaying && !recorder.replaying && generation === profileGeneration })) profileKey = next; }
  catch (error) { message(`Saved profile; view unavailable: ${error.message}`); }
}
async function mountAdjustments(data) {
  if (!data.profile || adjustments || disposed) return;
  const { mountHandAdjustments } = await import('./hands-adjustments.js');
  if (disposed) return;
  adjustments = mountHandAdjustments($('hands-adjustments-root'), {
    setup: $('hands-setup'),
    load: presetId => request('GET', null, presetId ? `/api/hands?presetId=${encodeURIComponent(presetId)}` : '/api/hands'),
    serialize: operation => enqueue(async () => {
      beginWrite();
      try { const result = await operation(); if (!disposed) { snapshot = result; renderSource(); } return result; }
      finally { endWrite(); }
    }),
    apply: async body => {
      const result = await request('POST', body, '/api/hands/apply');
      snapshot = { ...snapshot, ...result }; renderSource(); await applyViewProfile(result); return result;
    },
  });
  // The Display tab starts with what is drawn at all (the skeleton and the hand mesh), the same switches as the
  // viewport's Display widget and kept in step with it.
  const appearance = $('hands-adjustments-root').querySelector('[id$="-panel-appearance"]');
  if (appearance && !$('hands-display-show')) {
    const field = document.createElement('div'); field.className = 'xrb-field-label';
    field.innerHTML = '<div id="hands-display-show" class="hands-display-toggles" role="group" aria-label="Display"></div>';  // the tab is named Display
    appearance.prepend(field);
  }
  renderDisplayChoices();
}
async function load(discard = false) {
  const read = ++readGeneration, generation = profileGeneration, epoch = adjustments?.deliveryEpoch;
  try {
    const data = await request('GET'); if (disposed || read !== readGeneration || writes) return;
    if (data.presetProblem) toast({ title: 'Hand presets', message: data.presetProblem, tone: 'err', id: 'hands-presets-state' }); else closeToast('hands-presets-state');
    if (snapshot?.presetId && data.presetId !== snapshot.presetId) {
      // A run boundary always retires its drafts. They must never leak into an idle preset or another app.
      if (snapshot.runtime || data.runtime) { await reloadPreset(data); return; }
      // Another browser changed the workspace selection. Never rebase this page's drafts into that preset.
      if (!sourceEdit && $('hands-correction-root').dataset.dirty !== 'true' && $('hands-correction-root').dataset.saving !== 'true' && $('hands-adjustments-root').dataset.dirty !== 'true' && $('hands-postprocessing-root').dataset.dirty !== 'true' && $('hands-postprocessing-root').dataset.saving !== 'true') await reloadPreset(data);
      return;
    }
    const drawingChanged = data.runtime && JSON.stringify(snapshot?.drawing) !== JSON.stringify(data.drawing);
    snapshot = data;
    if (drawingChanged) refreshDrawing(data);
    if (sourceReadError && !sourceEdit) { sourceReadError = false; message(); }
    renderSource();
    await mountAdjustments(data); if (disposed || read !== readGeneration) return;
    adjustments?.refresh(data, { discard });
    adjustments?.updateDelivery(data.delivery, data.deliveryState, data.revision, epoch);
    await applyViewProfile(data, generation);
  } catch (error) { if (isPanelUnavailable(error)) return; if (!disposed && read === readGeneration && !sourceEdit) { sourceReadError = true; message(error.message); $('hands-source-recovery').hidden = false; } }
}
async function saveSource(review = false) {
  if (!sourceEdit || sourceBusy) return;
  if (review && sourceConflict) sourceEdit.base = sourceConflict;
  const edit = sourceEdit; sourceBusy = true; message(); renderSource();
  try {
    const result = await enqueue(async () => {
      beginWrite();
      try {
        return await commitHandsFields({ base: edit.base, changes: { selected: edit.value }, load: () => request('GET', null, edit.base.presetId ? `/api/hands?presetId=${encodeURIComponent(edit.base.presetId)}` : '/api/hands'), read: data => key(data.selected),
          save: (current, changes) => request('PUT', { presetId: edit.base.presetId, provider: changes.selected ? { owner: changes.selected.split('/')[0], id: changes.selected.split('/')[1] } : null, revision: current.revision, registryRevision: current.registryRevision }) });
      } finally { endWrite(); }
    });
    if (disposed) return;
    snapshot = result; sourceEdit = sourceConflict = null; message();
  } catch (error) {
    if (disposed) return;
    sourceConflict = error.current ?? null;
    const saved = sourceConflict ? sourceConflict.providers.find(p => key(p) === key(sourceConflict.selected))?.label ?? (key(sourceConflict.selected) || 'No provider') : '';
    message(sourceConflict ? `Changed elsewhere. Saved: ${saved}. Retry your choice or use saved.` : `Couldn't save provider. ${error.message.replace(/;?\s*reload before (saving|applying)/ig, '')}`);
  } finally { sourceBusy = false; if (!disposed) { renderSource(); void load(); } }
}
$('hands-provider').addEventListener('change', () => {
  if (!snapshot || sourceBusy || snapshot.runtime) return;
  const value = $('hands-provider').value;
  if (value && !snapshot.providers.some(p => key(p) === value && p.available)) { renderSource(); return; }
  sourceEdit = { base: snapshot, value }; sourceConflict = null; void saveSource();
});
$('hands-form').addEventListener('submit', event => event.preventDefault());
$('hands-source-retry').addEventListener('click', () => { if (sourceEdit) void saveSource(true); else { message(); void load(); } });
$('hands-source-discard').addEventListener('click', () => { sourceEdit = sourceConflict = null; message(); void load(); });
const navigation = mountToolNavigation($('hands-menu-button'), $('hands-menu'), { origin: location.origin, current: 'hands' });
// Object shape and grid color are viewer preferences, remembered in this browser only.
const stored = key => { try { return localStorage.getItem(key) ?? ''; } catch { return ''; } };
const store = (key, value) => { if (snapshot?.runtime) return; try { localStorage.setItem(key, value); } catch { /* Storage may be blocked. */ } };
let refreshMeshStyle = () => {};
function refreshDrawing(data) {
  const drawing = data.runtime ? data.drawing : null;
  $('hands-display-options').value = drawing ? JSON.stringify(['skeleton', 'mesh'].filter(k => drawing[k])) : stored('xrb.hands.display') || '["skeleton","mesh"]';
  // The mesh colour belongs to the preset (its appearance), so a running app shows the same skin as this page.
  const appearance = { ...data.appearanceDefaults, ...data.profile?.appearance };
  const linear = appearance.meshColorLinear ?? [.807, .473, .305];
  const color = '#' + linear.map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
  applyDisplay(); renderDisplayChoices(); refreshMeshStyle(drawing?.meshStyle ?? { color, brightness: appearance.meshBrightness ?? 1 });
}
let pendingDrawing = null, drawingFlush = null;
function tuneDrawing(drawing) {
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
            if (result.deliveryState === 'failed') throw new Error(result.delivery);
            closeToast('hands-live-drawing');
          }
        } catch (error) { if (!disposed && snapshot?.presetId === next.presetId) toast({ title: 'Live hand drawing', message: error.message, tone: 'err', id: 'hands-live-drawing' }); }
      }
    } finally { endWrite(); drawingFlush = null; }
  });
}
function mountViewPreferences() {
  const object = $('hands-object'), swatch = $('hands-grid-color');
  object.value = ['cube', 'sphere', 'suzanne'].includes(stored('xrb.hands.object')) ? stored('xrb.hands.object') : 'cube';
  object.addEventListener('change', () => { store('xrb.hands.object', object.value); void view?.setObject(object.value); });
  void view?.setObject(object.value);
  const opacity = $('hands-grid-opacity'), range = $('hands-grid-opacity-range');
  const savedOpacity = Number.parseFloat(stored('xrb.hands.gridOpacity'));
  let gridColor = /^#[0-9a-f]{6}$/i.test(stored('xrb.hands.gridColor')) ? stored('xrb.hands.gridColor') : '#ffffff';
  let gridOpacity = Number.isFinite(savedOpacity) ? Math.min(1, Math.max(0, savedOpacity)) : .1;
  const applyGrid = () => { swatch.style.backgroundColor = gridColor; opacity.value = String(gridOpacity); range.value = String(gridOpacity); view?.setGrid({ color: gridColor, opacity: gridOpacity }); };
  const setOpacity = (value, save) => { const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; gridOpacity = Math.min(1, Math.max(0, next)); applyGrid(); if (save) store('xrb.hands.gridOpacity', String(gridOpacity)); };
  range.addEventListener('input', () => setOpacity(range.value, true));
  opacity.addEventListener('input', () => setOpacity(opacity.value, false));
  opacity.addEventListener('change', () => setOpacity(opacity.value, true));
  applyGrid();
  // Object position (mm, panel space; default the screen centre 0, 0, 0).
  let position = { x: 0, y: 0, z: 0 };
  try { const saved = JSON.parse(stored('xrb.hands.objectPosition') || 'null'); if (saved) for (const axis of ['x', 'y', 'z']) if (Number.isFinite(saved[axis])) position[axis] = Math.min(300, Math.max(-300, saved[axis])); } catch { /* Defaults stay. */ }
  const applyPosition = () => {
    for (const axis of ['x', 'y', 'z']) $(`hands-object-${axis}`).value = String(position[axis]);
    view?.setObjectPosition(position.x / 1000, position.y / 1000, position.z / 1000);
  };
  for (const field of document.querySelectorAll('[data-object-axis]')) {
    const update = save => { const value = Number.parseFloat(field.value); if (!Number.isFinite(value)) return; position[field.dataset.objectAxis] = Math.min(300, Math.max(-300, value)); applyPosition(); if (save) store('xrb.hands.objectPosition', JSON.stringify(position)); };
    field.addEventListener('input', () => update(false));
    field.addEventListener('change', () => update(true));
  }
  applyPosition();
  installNumberSteppers($('hands-setup'));
  // Mesh color (Post-process layer card): the preset's mesh colour and brightness (1 = as chosen, up to 2). Edits go
  // through the adjustments form, so they are saved with the preset and reach a running app like any other appearance.
  const meshSwatch = $('hands-mesh-color'), meshBrightness = $('hands-mesh-brightness'), meshRange = $('hands-mesh-brightness-range');
  if (meshSwatch) {
    let meshColor = '#e8b796', meshLight = 1;
    const meshField = key => $('hands-adjustments-root').querySelector(`[data-field="appearance.${key}"]`);
    const commitMesh = (commit) => {
      const colorField = meshField('meshColorLinear'), lightField = meshField('meshBrightness');
      if (!colorField || !lightField) return;
      colorField.value = meshColor; lightField.value = String(meshLight);
      for (const field of [colorField, lightField]) { field.dispatchEvent(new Event('input', { bubbles: true })); if (commit) field.dispatchEvent(new Event('change', { bubbles: true })); }
    };
    // While an app runs, a live drawing update previews every step at once; the preset is saved when the edit ends.
    const applyMesh = (tune = false) => { meshSwatch.style.backgroundColor = meshColor; meshBrightness.value = String(meshLight); meshRange.value = String(meshLight); view?.setMeshStyle?.({ color: meshColor, brightness: meshLight }); if (tune) tuneDrawing({ meshStyle: { color: meshColor, brightness: meshLight } }); };
    refreshMeshStyle = style => { meshColor = style?.color ?? meshColor; meshLight = style?.brightness ?? meshLight; applyMesh(); };
    const setMeshLight = (value, commit) => { const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; meshLight = Math.min(2, Math.max(0, next)); applyMesh(true); commitMesh(commit); };
    meshRange.addEventListener('input', () => setMeshLight(meshRange.value, false));
    meshRange.addEventListener('change', () => setMeshLight(meshRange.value, true));
    meshBrightness.addEventListener('input', () => setMeshLight(meshBrightness.value, false));
    meshBrightness.addEventListener('change', () => setMeshLight(meshBrightness.value, true));
    meshSwatch.addEventListener('click', () => {
      const owner = snapshot?.presetId;
      openColorPopover(meshSwatch, { value: meshColor,
        onInput: color => { if (snapshot?.presetId !== owner) return; meshColor = color; applyMesh(true); commitMesh(false); },
        onClose: color => { if (snapshot?.presetId !== owner) return; meshColor = color; applyMesh(true); commitMesh(true); } });
    });
    installNumberSteppers(meshSwatch.closest('.xrb-field-label'));
    applyMesh(false);
  }
  // The corrective skeleton's colour is a viewer preference (this browser only): it tells the corrected skeleton apart
  // from the provider's own, which keeps the preset's colours. Apps draw only the corrected skeleton, in preset colours.
  const correctiveSwatch = $('hands-correction-color');
  if (correctiveSwatch) {
    let correctiveColor = stored('xrb.hands.correctiveColor') || '#facc15';
    const applyCorrective = () => { correctiveSwatch.style.backgroundColor = correctiveColor; view?.setCorrectiveColor?.(correctiveColor); };
    correctiveSwatch.addEventListener('click', () => openColorPopover(correctiveSwatch, { value: correctiveColor,
      onInput: color => { correctiveColor = color; applyCorrective(); },
      onClose: color => { correctiveColor = color; try { localStorage.setItem('xrb.hands.correctiveColor', color); } catch { /* Storage may be blocked. */ } applyCorrective(); } }));
    applyCorrective();
  }
  swatch.addEventListener('click', () => {
    const owner = snapshot?.presetId;
    openColorPopover(swatch, { value: gridColor,
      onInput: color => { if (snapshot?.presetId !== owner) return; gridColor = color; applyGrid(); },
      onClose: color => { if (snapshot?.presetId !== owner) return; gridColor = color; store('xrb.hands.gridColor', color); applyGrid(); } });
  });
}
// A page cannot open Chrome's own pages; the panel opens its policy page as a new Chrome tab.
const openChromePolicies = async () => {
  const response = await fetch('/api/browser/chrome-policy', { method: 'POST' }).catch(() => null);
  if (!response?.ok) toast({ title: 'Could not open Chrome policies', message: (await response?.json().catch(() => ({})))?.error ?? '', tone: 'err' });
};
const disposeShell = mountHandsShell({ resetView: () => view?.resetView(), setViewOptions: options => view?.setViewOptions(options), setHost: (...args) => view?.setHost(...args),
  // Chrome opens a window fullscreen only on a click inside it, unless its policy allows this panel: one menu item adds
  // the panel to that policy and opens chrome://policy, where Reload policies applies it.
  autoFullscreen: {
    label: 'Fullscreen without a click',
    status: async () => (await fetch('/api/browser/auto-fullscreen', { cache: 'no-store' })).json(),
    async allow() {
      const response = await fetch('/api/browser/auto-fullscreen', { method: 'POST' }), body = await response.json().catch(() => ({}));
      if (!response.ok) { toast({ title: 'Could not change the Chrome policy', message: body.error ?? '', tone: 'err' }); throw new Error(body.error); }
      toast({ title: 'Added to Chrome policy', message: 'The 3D view now opens fullscreen without a click.', actions: [{ label: 'Open Chrome policies', onClick: openChromePolicies }] });
      return body;
    },
    async disallow() {
      const response = await fetch('/api/browser/auto-fullscreen', { method: 'DELETE' }), body = await response.json().catch(() => ({}));
      if (!response.ok) { toast({ title: 'Could not change the Chrome policy', message: body.error ?? '', tone: 'err' }); throw new Error(body.error); }
      toast({ title: 'Removed from Chrome policy', message: 'The 3D view needs a click to go fullscreen again.', actions: [{ label: 'Open Chrome policies', onClick: openChromePolicies }] });
      return body;
    },
  } });
// Display (viewer toolbar): show or hide the skeleton and the active mesh layer in the view only; remembered per browser.
const displayValue = () => { try { return JSON.parse($('hands-display-options').value); } catch { return ['skeleton', 'mesh']; } };
try { const saved = JSON.parse(stored('xrb.hands.display') || 'null'); if (Array.isArray(saved)) $('hands-display-options').value = JSON.stringify(saved); } catch {}
const applyDisplay = () => { const value = displayValue(); view?.setDisplay?.({ skeleton: value.includes('skeleton'), mesh: value.includes('mesh'), raw: value.includes('raw') }); };
$('hands-display-options').addEventListener('change', () => { store('xrb.hands.display', $('hands-display-options').value); applyDisplay(); renderDisplayChoices(); const value = displayValue(); tuneDrawing({ skeleton: value.includes('skeleton'), mesh: value.includes('mesh') }); });
let displayLayer, displayCorrection = null, displayActivity = null, displayTracking = null;
/** The Display widget's checkboxes: Skeleton, plus the active mesh layer once a post-processing plugin offers one. */
/** "SOMA hand mesh" -> "SOMA": the group heading already says Hand mesh. */
export const shortLayerName = label => String(label ?? '').replace(/\s*hand\s+mesh$/i, '').trim() || String(label ?? '');
/** The selected skeleton provider's name for the Skeleton group, or a plain Skeleton before one is known. */
const skeletonName = () => snapshot?.providers?.find(p => key(p) === key(snapshot.selected))?.label ?? 'Skeleton';
const renderDisplayChoices = () => {
  // Two groups: the skeleton (named by its provider) and the hand mesh layer (short name, then its state badge).
  // A layer whose prerequisites are not installed cannot draw anything: its choice is shown disabled and unchecked.
  const value = displayValue();
  // With a filter (corrective) layer on, the provider's own skeleton is the uncorrected one ("raw") and the filter adds
  // its corrected skeleton under the filter's name.
  const skeletons = displayCorrection ? [['raw', skeletonName(), true], ['skeleton', displayCorrection.label ?? 'Corrected skeleton', true]] : [['skeleton', skeletonName(), true]];
  const groups = [['Skeleton', skeletons], ...(displayLayer ? [['Hand mesh', [['mesh', shortLayerName(displayLayer.label), displayLayer.ready, displayLayer.label]]]] : [])];
  const root = $('hands-display-choices'); root.replaceChildren();
  let shown = 0, on = 0;
  for (const [heading, choices] of groups) {
    const title = document.createElement('span'); title.className = 'hands-display-group'; title.textContent = heading; root.append(title);
    for (const [choice, label, ready, fullName = label] of choices) {
      shown++; if (ready && value.includes(choice)) on++;
      const pill = document.createElement('label'); pill.className = 'hands-display-check';
      const box = document.createElement('input'); box.type = 'checkbox'; box.checked = ready && value.includes(choice); box.disabled = !ready;
      pill.dataset.tooltip = ready ? fullName : `Install ${fullName}'s prerequisites in the Layers tab first`;
      box.addEventListener('change', () => {
        const next = displayValue().filter(item => item !== choice); if (box.checked) next.push(choice);
        $('hands-display-options').value = JSON.stringify(next); $('hands-display-options').dispatchEvent(new Event('change'));
      });
      const name = document.createElement('span'); name.className = 'hands-display-name'; name.textContent = label;
      pill.append(box, name);
      // Each row holds its state badge's space (tracking for the skeleton, the layer state for the mesh), so the box
      // keeps one width as states come and go.
      const badge = choice === 'mesh' ? displayActivity : choice === (displayCorrection ? 'raw' : 'skeleton') ? displayTracking : null;
      { const slot = document.createElement('span'); slot.className = 'hands-display-slot'; const state = document.createElement('span'); state.className = 'hands-display-state'; state.dataset.tone = badge?.tone ?? ''; state.textContent = badge?.text ?? ''; state.toggleAttribute('data-empty', !badge); slot.append(state); pill.append(slot); }
      root.append(pill);
    }
  }
  $('hands-display-count').textContent = `${on} of ${shown}`;
  // The skeleton's options apply only while it is displayed.
  { const group = $('hands-adjustments-root').querySelector('[data-skeleton-group]');
    if (group) { const on = value.includes('skeleton'); group.toggleAttribute('inert', !on); group.classList.toggle('is-disabled', !on); } }
  // Display tab: the same choices as plain checkboxes (skeleton by provider name, mesh by layer name).
  const show = $('hands-display-show');
  if (show) {
    show.replaceChildren();
    for (const [, choices] of groups) for (const [choice, label, ready, fullName = label] of choices) {
      const toggle = document.createElement('label'); toggle.className = 'toggle';
      if (!ready) toggle.dataset.tooltip = `Install ${fullName}'s prerequisites in the Layers tab first`;
      const box = document.createElement('input'); box.type = 'checkbox'; box.dataset.showChoice = choice;
      box.checked = ready && value.includes(choice); box.disabled = !ready;
      box.addEventListener('change', () => {
        const next = displayValue().filter(item => item !== choice); if (box.checked) next.push(choice);
        $('hands-display-options').value = JSON.stringify(next); $('hands-display-options').dispatchEvent(new Event('change'));
      });
      toggle.append(box, ` ${label}`);
      show.append(toggle);
    }
  }
};
// Collapsing the Display card is remembered per browser.
{ const widget = $('hands-display'), toggle = $('hands-display-toggle');
  const setCollapsed = collapsed => {
    widget.toggleAttribute('data-collapsed', collapsed); toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.dataset.tooltip = collapsed ? 'Show' : 'Hide'; toggle.setAttribute('aria-label', `${collapsed ? 'Show' : 'Hide'} display options`);
  };
  setCollapsed(stored('xrb.hands.displayCollapsed') === '1');
  toggle.addEventListener('click', () => { const collapsed = !widget.hasAttribute('data-collapsed'); setCollapsed(collapsed); store('xrb.hands.displayCollapsed', collapsed ? '1' : '0'); }); }
const showLayer = layer => {
  if (layer?.label === displayLayer?.label && layer?.ready === displayLayer?.ready) return; displayLayer = layer;
  renderDisplayChoices();
};
renderDisplayChoices();
const correctionRequest = async (method, body, suffix = '') => {
  const result = await request(method, body, `/api/hands/correction${suffix}`);
  if (method !== 'GET' && session.active) await session.refreshProfile();
  return result;
};
const correction = mountHandsPostprocessing($('hands-correction-root'), {
  correction: true,
  onLayer: layer => { if (JSON.stringify(layer) === JSON.stringify(displayCorrection)) return; displayCorrection = layer; renderDisplayChoices(); },
  load: presetId => correctionRequest('GET', null, presetId ? `?presetId=${encodeURIComponent(presetId)}` : ''),
  save: body => correctionRequest('PUT', body), retry: body => correctionRequest('POST', body, '/retry'),
  serialize: operation => enqueue(async () => { beginWrite(); try { return await operation(); } finally { endWrite(); } }),
});
const postprocessing = mountHandsPostprocessing($('hands-postprocessing-root'), {
  load: presetId => request('GET', null, presetId ? `/api/hands/postprocessing?presetId=${encodeURIComponent(presetId)}` : '/api/hands/postprocessing'),
  save: body => request('PUT', body, '/api/hands/postprocessing'),
  retry: body => request('POST', body, '/api/hands/postprocessing/retry'),
  onLayer: showLayer,
  // The layer's preparing/starting/failed state shows after its name in the viewport's Display box.
  onActivity: activity => { if (activity?.text === displayActivity?.text && activity?.tone === displayActivity?.tone) return; displayActivity = activity; renderDisplayChoices(); },
  serialize: operation => enqueue(async () => {
    beginWrite();
    try { return await operation(); } finally { endWrite(); }
  }),
});
async function reloadPreset(data = null) {
  const next = data ?? await request('GET');
  const mesh = await request('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(next.presetId)}`);
  const correctionData = await correctionRequest('GET', null, `?presetId=${encodeURIComponent(next.presetId)}`);
  correction.refresh(correctionData, { discard: true });
  snapshot = next; sourceEdit = sourceConflict = null; profileKey = '';
  renderSource(); adjustments?.refresh(next, { discard: true }); postprocessing.refresh(mesh, { discard: true });
  closeColorPopover(); refreshDrawing(next);
  await applyViewProfile(next);
}
// One presets menu for Setup, Transform, Display and Mesh, at the end of the side panel's tab bar.
{ const { mountHandsPresets } = await import('./hands-presets.js');
  const tabBar = document.querySelector('.hands-adjustment-tabs');
  if (tabBar) presetsMenu = mountHandsPresets(tabBar, [
    { id: 'adjust', get: () => adjustments?.presetReady ? adjustments : null },
    { id: 'mesh', get: () => postprocessing?.presetReady ? postprocessing : null },
    { id: 'correction', get: () => correction?.presetReady ? correction : null },
  ], { canImport: async () => !(await sendRequest('GET', null, '/api/hands/runtime')).presetId,
    onSelected: () => reloadPreset(), beforeChange: async () => {
    if (snapshot?.runtime) throw new Error('Stop the app before editing workspace presets.');
    await enqueue(async () => {});
    if ($('hands-correction-root').dataset.dirty === 'true' || $('hands-correction-root').dataset.saving === 'true' || sourceBusy || $('hands-adjustments-root').dataset.dirty === 'true' || $('hands-postprocessing-root').dataset.dirty === 'true' || $('hands-postprocessing-root').dataset.saving === 'true') throw new Error('Finish saving the current preset before switching.');
  } }); }
// The viewer's own side of the mesh stream: whether it got the stream address and whether its connection works.
{ let lastMesh = '';
  setInterval(() => {
    if (document.body.dataset.handsSession !== 'live' || !view) { lastMesh = ''; return; }
    const status = view.meshStatus ?? 'None', error = view.meshConnectError;
    const text = status === 'None' ? 'No mesh stream address from the session yet' : error ? `Could not connect to the mesh stream: ${error}` : status;
    if (text !== lastMesh) { lastMesh = text; handsActivity(text, { subject: 'Mesh', level: /fallback|unavailable|refused|failed/i.test(text) ? 'warn' : 'info' }); }
  }, 1000); }
// The Post-process tab stays in place; with no post-processing plugin it shows a short empty note.
const showPostEmpty = () => { $('hands-post-empty').hidden = !$('hands-postprocessing-root').hidden || !$('hands-correction-root').hidden; };
new MutationObserver(showPostEmpty).observe($('hands-correction-root'), { attributes: true, attributeFilter: ['hidden'] });
new MutationObserver(showPostEmpty).observe($('hands-postprocessing-root'), { attributes: true, attributeFilter: ['hidden'] }); showPostEmpty();
// One Add layer picker for both sections: Filters (corrective skeletons) first, then a line and Hand mesh. Each section
// still owns its layers: a pick goes to that section's own (hidden) picker, which adds the layer as before.
{ const picker = $('hands-layer-picker'), pickerValue = $('hands-layer-value');
  const sections = [
    { root: $('hands-correction-root'), title: 'Filters', layers: '[data-correction-layers]', value: '[data-correction-layer-value]', name: label => label },
    { root: $('hands-postprocessing-root'), title: 'Hand mesh', layers: '[data-mesh-layers]', value: '[data-mesh-layer-value]', name: shortLayerName },
  ];
  const sync = () => {
    const options = [], labels = {}, groups = {}, checked = [];
    for (const section of sections) {
      const layers = section.root.querySelector(section.layers), value = section.root.querySelector(section.value);
      if (section.root.hidden || !layers?.dataset.options) continue;
      const names = JSON.parse(layers.dataset.labels || '{}');
      for (const key of layers.dataset.options.split('|').filter(Boolean)) {
        options.push(key); labels[key] = section.name(names[key] ?? key); groups[key] = section.title;
        if (value?.value === key) checked.push(key);
      }
    }
    picker.dataset.options = options.join('|'); picker.dataset.labels = JSON.stringify(labels);
    picker.dataset.groups = JSON.stringify(groups); picker.dataset.checked = checked.join('|');
    picker.hidden = !options.length; pickerValue.value = ''; refreshDropdown(picker);
    const added = sections.some(section => !section.root.hidden && section.root.querySelector('[data-mesh-layer], [data-correction-layer]')?.hidden === false);
    $('hands-layers-empty').hidden = picker.hidden || added;
  };
  // Re-read before the list opens, and whenever a section re-renders its choices.
  picker.addEventListener('pointerdown', sync, { capture: true }); picker.addEventListener('keydown', sync, { capture: true });
  for (const section of sections) new MutationObserver(sync).observe(section.root, { attributes: true, subtree: true, attributeFilter: ['hidden', 'data-options', 'data-labels'] });
  pickerValue.addEventListener('change', () => {
    const key = pickerValue.value; if (!key) return;
    for (const section of sections) {
      const layers = section.root.querySelector(section.layers), value = section.root.querySelector(section.value);
      if (!value || !layers?.dataset.options.split('|').includes(key)) continue;
      value.value = key; value.dispatchEvent(new Event('change', { bubbles: true })); break;
    }
    sync();
  });
  sync(); }
/** good / warn / bad colouring shared with the Apps stats dock; a dash is neutral. */
function rateTone(value, text, good, warn) {
  const n = Number(text), stat = value.parentElement;
  stat.classList.toggle('good', Number.isFinite(n) && n >= good);
  stat.classList.toggle('warn', Number.isFinite(n) && n < good && n >= warn);
  stat.classList.toggle('bad', Number.isFinite(n) && n < warn);
}
window.xrbRateTone = rateTone;
try {
  const { createHandsView } = await import('./hands-view.js');
  view = createHandsView({ canvas: $('hands-canvas'), viewport: $('hands-viewport'),
    // The view is ready once it renders; its rate is shown only while a hand session runs.
    onMetrics: metrics => { document.body.dataset.handsView = 'ready'; const render = document.body.dataset.handsSession === 'live' ? metrics.renderFps.toFixed(1) : '—'; if ($('hands-render-fps').textContent !== render) $('hands-render-fps').textContent = render; rateTone($('hands-render-fps'), render, 55, 40);
      const tip = `View render rate\n${render === '—' ? 'No frames yet' : `${(1000 / metrics.renderFps).toFixed(1)} ms per frame`}`; const stat = $('hands-render-fps').parentElement; if (stat.dataset.tooltip !== tip) stat.dataset.tooltip = tip; },
    onStatus: status => {
      if (status.phase === 'idle') { profileKey = ''; $('hands-tracking-fps').textContent = '—'; }
    },
  });
  // Grid and axes follow the View menu from the first frame; the object starts hidden.
  view.setViewOptions(JSON.parse($('hands-view-options').value));
  applyDisplay();
  mountViewPreferences();
} catch (error) { $('hands-view-error').hidden = false; $('hands-view-error').textContent = `3D view unavailable: ${error.message}`; }
// Retained integration API only: no recorder nodes or legacy tools enter the simplified page.
const recorder = mountProviderRecorder({ actions: document.createElement('div'), status: document.createElement('p'), view,
  restoreProfile: async () => { profileKey = ''; const generation = profileGeneration; try { await applyViewProfile(await request('GET'), generation); } catch (error) { message(error.message); } } });
const { createHandsSession } = await import('./hands-session.js');
const { createProviderFormat } = await import('./hands-provider-format.js');
const { decodeMessage } = await import('/sdk/protocol.js');
const { handProfile } = await import('/sdk/hand-profile.js');
const session = createHandsSession({ view, replaying: () => recorder.replaying, decode: decodeMessage });
const recordingFormat = createProviderFormat({ decode: decodeMessage, normalize: handProfile });
const { mountHandsLiveControls } = await import('./hands-live-controls.js');
const liveControls = mountHandsLiveControls({ session, view, load: () => request('GET'),
  onTracking: tracking => { if (tracking?.text === displayTracking?.text && tracking?.tone === displayTracking?.tone) return; displayTracking = tracking; renderDisplayChoices(); } });
export const handsPage = { get view() { return view; }, get snapshot() { return snapshot; }, recorder, session, recordingFormat, request };
const events = new EventSource('/api/events');
listenForToasts(events);
// The console (status bar) shares this page's event stream, and opens on Hands lines here (see console.js sourcePreset).
document.xrbConsole?.useEvents(events);
document.xrbConsole?.configure({ sourcePreset: ['hands'] });
events.addEventListener('hands-changed', () => { profileGeneration++; void session.refreshProfile().catch(() => {}); void load(); });
events.addEventListener('plugins-changed', () => { void load(); });
events.addEventListener('run', () => { void load(); });
// A newer read retires an older one, so a poll must never start while a read is still in flight: when the read takes
// longer than the interval, every answer would be discarded and the page would never receive its data.
let reading = 0;
const pollLoad = () => { reading++; return load().finally(() => { reading--; }); };
const deliveryTimer = setInterval(() => { if (!writes && !reading) void pollLoad(); }, 1000);
addEventListener('beforeunload', event => { if (sourceEdit || sourceBusy) { event.preventDefault(); event.returnValue = ''; } });
// Opened from an app's Settings (gear beside Hands): edit that app's preset. The choice becomes the Hands selection
// once, then the address loses the parameter so a reload does not switch again.
{
  const wanted = new URLSearchParams(location.search).get('preset');
  if (wanted && /^[a-zA-Z0-9-]{1,80}$/.test(wanted)) {
    try {
      const list = await (await fetch('/api/hands/presets', { cache: 'no-store' })).json();
      if (list.selected !== wanted && list.presets?.some(p => p.id === wanted))
        await fetch('/api/hands/presets/selected', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: wanted, revision: list.revision }) });
    } catch { /* the page still opens on the current selection */ }
    const url = new URL(location.href); url.searchParams.delete('preset'); history.replaceState(null, '', url);
  }
}
addEventListener('pagehide', () => { disposed = true; readGeneration++; clearInterval(deliveryTimer); events.close(); liveControls.dispose(); session.dispose(); recorder.dispose(); adjustments?.dispose(); correction.dispose(); postprocessing.dispose(); presetsMenu?.dispose(); navigation?.(); disposeShell(); view?.dispose(); }, { once: true });
await pollLoad();
void pageLoading.finish();
