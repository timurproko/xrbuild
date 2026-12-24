import { drawDebugOverlayFrame } from '../debug-overlay-dialog.tsx';
import { state } from '../core.js';
import { installIcons, enhanceSelects, mountPositionPicker, setTabDot, openColorPopover, installNumberSteppers } from '../../../design-system/design-system.js';
import { toast } from '../../../design-system/enhancers/toast.js';
import { mountShortcutRecorder } from '../../../shared/shortcut.js';
import { drawHandsAdjustFrame } from '../hands-adjust-dialog.tsx';
import { report, action, api } from '../api.js';
import { logicalInputNames } from '../../../shared/models/provider-choice.js';
import { handPresetBadge, handPresetReadiness } from '../../../shared/models/hand-preset-status.js';
import { refreshSettings } from '../run-params.js';
import { inReactRoot } from '../../../shared/react-root.js';
import { renderDetail } from '../workflow.js';
import { pluginsView } from '../loading.js';
import { selected, field } from './project-basics.js';
import { projectRunning, saveAppHandPreset, isHeadset } from './run-overrides.js';
import { handPresetStatus } from '../detail.js';
import { projectSurface } from './surface.js';

/**
 * The Debug page's Overlay settings in a dialog: shared by every app, saved as they are chosen and shown at once by a
 * running app. The widgets stay on the Debug page, where they are arranged into presets.
 */
export async function openDebugOverlaySettings() {
  const dialog = document.createElement('dialog');
  dialog.className = 'xrb-dialog debug-overlay-dialog';
  dialog.setAttribute('aria-labelledby', 'debug-overlay-dialog-title');
  drawDebugOverlayFrame(dialog, { icon: state.managedPlugins?.find((p) => p.id === 'bundled:debug') ?? { glyph: '〽️' } });
  document.body.append(dialog);
  installIcons(dialog);
  dialog.tabIndex = -1; dialog.showModal(); dialog.focus();
  let settings = null;
  const stopSelects = enhanceSelects(dialog);
  const close = () => { settings?.dispose(); stopSelects(); dialog.remove(); };
  dialog.querySelector('.xrb-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', close, { once: true });
  const notify = (message, tone = 'warn') => toast({ id: 'debug-overlay-dialog', title: 'Debug', message, tone, timeoutMs: tone === 'warn' ? 8000 : 4000 });
  try {
    const status = await fetch('/api/debug', { cache: 'no-store' }).then((response) => response.json());
    if (!status.available) throw new Error(status.reason || 'The Debug plugin is unavailable.');
    if (!document.querySelector('link[data-debug-css]')) {
      const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = status.style; link.dataset.debugCss = ''; document.head.append(link);
    }
    const { mountOverlaySettings } = await import(status.board);
    if (!dialog.isConnected) return;
    const mounted = await mountOverlaySettings(dialog.querySelector('#debug-overlay-dialog-root'), { notify, shortcutRecorder: mountShortcutRecorder, positionPicker: mountPositionPicker });
    if (dialog.isConnected) settings = mounted; else mounted.dispose();
    dialog.querySelector('.debug-overlay-body')?.classList.remove('is-loading');
  } catch (error) {
    notify(`Could not show the overlay settings: ${error.message}`);
    if (dialog.open) dialog.close();
  }
}

export async function openHandsAdjust(presetId, presetName) {
  // The same rule as the Hands page: an edit here never changes a saved preset. The first one copies the app's preset
  // into Custom values, shown here; the app uses them once Save preset… in this dialog's presets menu made them a preset.
  const projectId = selected()?.id;
  if (!document.querySelector('link[data-hands-css]')) {
    const link = document.createElement('link'); link.rel = 'stylesheet'; link.href = '/features/hands/hands.css'; link.dataset.handsCss = ''; document.head.append(link);
  }
  const dialog = document.createElement('dialog');
  dialog.className = 'xrb-dialog hands-adjust-dialog';
  dialog.setAttribute('aria-labelledby', 'hands-adjust-title');
  drawHandsAdjustFrame(dialog, { icon: state.managedPlugins?.find((p) => p.id === 'bundled:input-hands') ?? { glyph: '👋' }, presetLabel: presetId === 'default' ? 'Custom' : presetName });
  document.body.append(dialog);
  installIcons(dialog);
  // The body stays hidden until its tabs stand in their saved order with the first one selected: no flash of the
  // default tab first.
  const body = dialog.querySelector('.hands-adjust-body');
  body.style.visibility = 'hidden';
  dialog.tabIndex = -1; dialog.showModal(); dialog.focus();
  let editor = null, mesh = null, presetsMenu = null, following = false;
  const close = () => { editor?.dispose(); mesh?.dispose(); presetsMenu?.dispose(); dialog.remove(); };
  dialog.querySelector('.xrb-dialog-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('close', close, { once: true });
  const [{ mountHandAdjustments }, { handsRuntimeRequests, movedPreset }, { mountHandLayers, LAYER_COLORS, layerColorKey }, { applyTabOrder }] = await Promise.all([import('../../hands/hands-adjustments.js'), import('../../hands/hands-runtime-target.js'), import('../../hands/hands-layers.js'), import('../../../design-system/enhancers/tab-reorder.js')]);
  const moved = movedPreset();
  const send = async (method, body, endpoint) => {
    if (method !== 'GET' && document.xrbPanelRestarting) throw new Error('The panel is restarting');
    // `x-xrb-preset-app`: an edit here lands in this app's own Custom values, never in a saved preset, another app's
    // values or the workspace's Custom values.
    const sent = moved.request(endpoint, body), started = moved.epoch();
    const response = await fetch(sent.endpoint, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json', 'x-xrb-preset-edit': 'custom', 'x-xrb-preset-app': encodeURIComponent(projectId) }, body: JSON.stringify(sent.body) } : {}) });
    const data = await response.json(); if (!response.ok) { const error = new Error(data.error ?? 'Hands request failed'); error.status = response.status; throw error; }
    // The server moved this edit to the app's own Custom values: every tab of this dialog reloads them.
    if (method !== 'GET' && !sent.redirected && typeof data?.presetId === 'string' && data.presetId !== presetId && !projectRunning(selected())) { const custom = data.presetId, token = moved.epoch(); if (moved.note(body?.presetId ?? presetId, custom, started)) queueMicrotask(() => void followCustom(custom, token)); }
    return moved.answer(data, sent.redirected);
  };
  const request = handsRuntimeRequests(send);
  // While its app runs, the running copy (the runtime target) is edited; otherwise the app's own preset.
  const load = id => id ? send('GET', null, `/api/hands?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands') : send('GET', null, `/api/hands?presetId=${encodeURIComponent(presetId)}`);
  let queue = Promise.resolve();
  if (!dialog.isConnected) return;
  // Choosing a preset runs in the write queue, after any save already started, so its reads and refresh are the last thing the editors
  // adopt. From the choice until then the layer editors take no new edit: one made now would capture the old preset.
  // The choice starts at the row's click (`choosing`), not once the presets menu's list read still out has answered.
  let switching = 0, choosing = null;
  const holdEdits = () => {
    switching += 1; document.xrbHandsSwitching = true;
    let held = true;
    return () => { if (!held) return; held = false; if (--switching === 0) document.xrbHandsSwitching = false; };
  };
  function usePreset(id, name, options) {
    const release = holdEdits(); choosing?.(); choosing = null;
    const run = async () => { try { await applyPreset(id, name, options); } finally { release(); } };
    return queue = queue.then(run, run);
  }
  async function applyPreset(id, name, { save = true } = {}) {
    // The dialog shows the chosen values at once; the app's choice saves alongside.
    const saving = save ? saveAppHandPreset(projectId, id) : null;
    presetId = id; if (save) moved.clear();
    dialog.querySelector('[data-hands-adjust-preset]').textContent = id === 'default' ? 'Custom' : name ?? presetName;
    const [adjust, layer, filters] = await Promise.all([load(id), meshLoad(id), correctionLoad(id)]);
    editor?.refresh(adjust, { discard: true }); mesh?.mesh.refresh?.(layer, { discard: true }); mesh?.correction.refresh?.(filters, { discard: true }); mesh?.constraints?.refresh?.(filters, { discard: true });
    presetsMenu?.refresh();
    await saving;
  }
  async function followCustom(custom, token) {
    if (following || !dialog.isConnected) return;
    following = true;
    try { const follow = async () => { if (moved.epoch() === token) await applyPreset(custom, 'Custom', { save: false }); }; await (queue = queue.then(follow, follow)); } catch (error) { report(error); } finally { following = false; }
  }
  editor = mountHandAdjustments(dialog.querySelector('#hands-adjust-root'), {
    load,
    serialize: operation => (queue = queue.then(operation, operation)),
    apply: body => send('POST', body, '/api/hands/apply'),
  });
  // Layers: the Hands module's Layers tab as a third tab (same picker, cards, settings; saved and delivered the same way).
  // The tab keeps its `mesh` key, so a saved tab order still applies.
  const root = dialog.querySelector('#hands-adjust-root'), tabs = root.previousElementSibling?.querySelector('[role="tablist"]');
  const geometryTab = tabs?.querySelector('[data-tab="geometry"]');
  if (!geometryTab) { body.style.visibility = ''; done(); return; }  // the editor always renders its tab strip
  const prefix = geometryTab.id.replace(/-tab-geometry$/, '');
  const tab = document.createElement('button');
  Object.assign(tab, { type: 'button', className: 'xrb-tab', id: `${prefix}-tab-mesh`, textContent: 'Layers', tabIndex: -1 });
  tab.setAttribute('role', 'tab'); tab.dataset.tab = 'mesh'; tab.setAttribute('aria-controls', `${prefix}-panel-mesh`); tab.setAttribute('aria-selected', 'false');
  tabs.querySelector('[data-tab="appearance"]').after(tab);
  const panel = document.createElement('section');
  Object.assign(panel, { id: `${prefix}-panel-mesh`, className: 'xrb-sidebar-section', hidden: true });
  panel.setAttribute('role', 'tabpanel'); panel.setAttribute('aria-labelledby', tab.id);
  panel.append(Object.assign(document.createElement('div'), { className: 'hands-adjust-mesh xrb-stack' }));
  root.append(panel);
  // Opens on the first tab as the strip is ordered (tabs can be reordered by drag), not on the one first in markup.
  applyTabOrder(tabs);
  tabs.querySelector(':scope > [role="tab"]')?.click();
  body.style.visibility = '';
  // The tabs show at once, first one active; the preset's values fill in as they load.
  // Everything the tabs show loads at once; the content stays behind one spinner until all of it is in, so the
  // fields never fill in piece by piece.
  const done = () => body.classList.remove('is-loading');
  const meshLoad = id => id ? send('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands/postprocessing') : send('GET', null, `/api/hands/postprocessing?presetId=${encodeURIComponent(presetId)}`);
  const firstMeshRequest = meshLoad(), firstMesh = firstMeshRequest.catch(() => null);
  let meshFirstUsed = false;
  let appearance = {}, first = null;
  try { const data = first = await load(); appearance = { ...data.appearanceDefaults, ...data.profile?.appearance }; editor.refresh(data, { discard: true }); }
  catch (error) { toast({ title: 'Hands', message: error.message, tone: 'err' }); dialog.close(); return; }
  // Filters read and write like hand meshes: the app's preset, or the running copy while the app runs.
  const correctionLoad = id => id ? send('GET', null, `/api/hands/correction?presetId=${encodeURIComponent(id)}`) : projectRunning(selected()) ? request('GET', null, '/api/hands/correction') : send('GET', null, `/api/hands/correction?presetId=${encodeURIComponent(presetId)}`);
  const serialize = operation => (queue = queue.then(operation, operation));
  let displayLayer = () => {};
  mesh = mountHandLayers(panel.firstElementChild, {
    // The Layers tab carries an amber dot while a layer waits for its prerequisites, seen from every other tab too.
    onNeedsSetup: needs => setTabDot(tab, needs ? 'warning' : null, 'Needs setup'),
    mesh: {
      // Its first read is the request already in flight.
      load: id => (!id && !meshFirstUsed ? (meshFirstUsed = true, firstMeshRequest) : meshLoad(id)),
      save: body => send('PUT', body, '/api/hands/postprocessing'),
      retry: body => send('POST', body, '/api/hands/postprocessing/retry'),
      serialize,
      // A layer added or removed here shows in the Display tab's row at once.
      onLayer: layer => displayLayer(layer),
    },
    correction: {
      load: correctionLoad,
      save: body => send('PUT', body, '/api/hands/correction'),
      retry: body => send('POST', body, '/api/hands/correction/retry'),
      serialize,
    },
  });
  // The same presets menu as the Hands page, for this app's preset: choosing one switches the app to it; Save preset…
  // stores the values shown (Custom, or the preset in use) into a preset. Workspace presets are locked while the app runs.
  { const { mountPresetMenu } = await import('../../shell/preset-menu.js');
    const presetApi = (method = 'GET', suffix = '', body) => send(method, body, `/api/hands/presets${suffix}`);
    const listed = async () => { const data = await presetApi(); return { presets: data.presets.filter((item) => item.id !== 'default'), revision: data.revision, selected: presetId }; };
    const slot = dialog.querySelector('.hands-adjust-presets');
    presetsMenu = mountPresetMenu(slot, { classPrefix: 'hands', confirmDelete: true, onError: report, load: listed, waitForInitialLoad: true,
      onChoose: () => (choosing = holdEdits()),
      disabledReason: () => projectRunning(selected()) ? 'Locked while the app runs' : null,
      mutate: async (operation, args, state) => {
        const revision = state.revision, name = (id) => state.presets.find((item) => item.id === id)?.name;
        if (operation === 'select') { await usePreset(args.id, name(args.id)); return listed(); }
        if (operation === 'reorder') { const order = state.presets.map((item) => item.id); order.splice(args.index, 0, ...order.splice(order.indexOf(args.id), 1)); await presetApi('PUT', '/order', { order: ['default', ...order], revision }); return listed(); }
        if (operation === 'rename') { await presetApi('PATCH', `/${args.id}`, { name: args.name, revision }); if (args.id === presetId) dialog.querySelector('[data-hands-adjust-preset]').textContent = args.name; return listed(); }
        if (operation === 'delete') {
          // Deleting the app's preset keeps its values here as Custom; the app's choice stays and shows as not available.
          const deleted = await presetApi('DELETE', `/${args.id}`, { revision, app: projectId, ...(args.id === presetId ? { keepValues: true } : {}) });
          if (args.id === presetId) await usePreset(deleted.kept ?? 'default', 'Custom', { save: false });
          return listed();
        }
        if (operation === 'save' && args.id) { await presetApi('PUT', `/${args.id}/values`, { from: presetId, revision, app: projectId }); await usePreset(args.id, name(args.id)); return listed(); }
        const added = await presetApi('POST', '', { name: args.name, from: operation === 'duplicate' ? args.id : presetId, revision, app: projectId });
        if (operation === 'save') await usePreset(added.created ?? added.selected, args.name);
        return listed();
      },
      // Reset edits the values like any other edit, so it lands in Custom too.
      reset: async () => { if (document.xrbPanelRestarting) return; await Promise.all([editor, mesh?.mesh].filter((item) => item?.presetReady).map((item) => item.applyPreset(item.presetDefaults()))); },
    });
  }
  // Each skeleton layer's colour is the Hands view's own preference, kept per browser as on the Hands page; the swatch sits in its card's header.
  for (const [slot, rootId] of [['smoothing', 'hands-correction-root'], ['constraints', 'hands-constraints-root']]) {
    const layerSwatch = panel.querySelector(`#${rootId} [data-corrective-swatch]`);
    if (!layerSwatch) continue;
    let color = LAYER_COLORS[slot];
    try { color = localStorage.getItem(layerColorKey(slot)) || color; } catch { /* storage unavailable */ }
    const paint = () => { layerSwatch.style.backgroundColor = color; };
    paint();
    layerSwatch.addEventListener('click', () => openColorPopover(layerSwatch, { value: color,
      onInput: next => { color = next; paint(); },
      onClose: next => { color = next; paint(); try { localStorage.setItem(layerColorKey(slot), next); } catch { /* storage unavailable */ } } }));
  }
  // The layer card's colour and brightness are the preset's mesh appearance: edit them through the adjustments form.
  const linearHex = rgb => '#' + rgb.map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
  let meshColor = linearHex(appearance.meshColorLinear ?? [.807, .473, .305]), meshLight = appearance.meshBrightness ?? 1;
  const swatch = panel.querySelector('#hands-mesh-color'), number = panel.querySelector('#hands-mesh-brightness'), range = panel.querySelector('#hands-mesh-brightness-range');
  const field = key => root.querySelector(`[data-field="appearance.${key}"]`);
  const commitMesh = commit => {
    if (document.xrbPanelRestarting) return;
    const colorField = field('meshColorLinear'), lightField = field('meshBrightness'); if (!colorField || !lightField) return;
    colorField.value = meshColor; lightField.value = String(meshLight);
    for (const f of [colorField, lightField]) { f.dispatchEvent(new Event('input', { bubbles: true })); if (commit) f.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  const show = () => { if (swatch) swatch.style.backgroundColor = meshColor; if (number) number.value = String(meshLight); if (range) range.value = String(meshLight); };
  const light = (value, commit) => { if (document.xrbPanelRestarting) { show(); return; } const next = Number.parseFloat(value); if (!Number.isFinite(next)) return; meshLight = Math.min(2, Math.max(0, next)); show(); commitMesh(commit); };
  range?.addEventListener('input', () => light(range.value, false)); range?.addEventListener('change', () => light(range.value, true));
  number?.addEventListener('input', () => light(number.value, false)); number?.addEventListener('change', () => light(number.value, true));
  swatch?.addEventListener('click', () => {
    // The popover keeps the colour typed during a reload; once the panel is back, closing must not save it unless a fresh colour was chosen since.
    let discarded = false;
    openColorPopover(swatch, { value: meshColor, paused: () => !!document.xrbPanelRestarting,
      onInput: color => { discarded = !!document.xrbPanelRestarting; if (discarded) return; meshColor = color; show(); commitMesh(false); },
      onClose: color => { if (discarded || document.xrbPanelRestarting) return; meshColor = color; show(); commitMesh(true); } });
  });
  installNumberSteppers(panel); show();
  // Display tab: the same Display row as the Hands page (skeleton by provider name, mesh by layer name). While the app
  // runs it switches what the app draws; otherwise it is the Hands view preference shared with the Hands page.
  const appearancePanel = root.querySelector('[id$="-panel-appearance"]');
  if (appearancePanel) {
    const field = document.createElement('div'); field.className = 'xrb-field-label';
    // The tab is named Display.
    const toggles = Object.assign(document.createElement('div'), { className: 'hands-display-toggles' });
    toggles.setAttribute('role', 'group'); toggles.setAttribute('aria-label', 'Display'); toggles.dataset.handsAdjustDisplay = '';
    field.append(toggles);
    appearancePanel.prepend(field);
    const row = field.querySelector('[data-hands-adjust-display]');
    let hands = null, layer = null;
    const stored = () => { try { const v = JSON.parse(localStorage.getItem('xrb.hands.display') ?? 'null'); return Array.isArray(v) ? v : ['skeleton', 'mesh']; } catch { return ['skeleton', 'mesh']; } };
    const current = () => hands?.runtime && hands.drawing ? ['skeleton', 'mesh'].filter(k => hands.drawing[k]) : stored();
    const render = () => {
      const value = current(), providerKey = hands?.selected ? `${hands.selected.owner}/${hands.selected.id}` : '';
      const skeleton = hands?.providers?.find(p => `${p.owner}/${p.id}` === providerKey)?.label ?? 'Skeleton';
      const choices = [['skeleton', skeleton, true, skeleton], ...(layer ? [['mesh', layer.short, layer.ready, layer.label]] : [])];
      row.replaceChildren(...choices.map(([choice, label, ready, full]) => {
        const toggle = document.createElement('label'); toggle.className = 'toggle';
        if (!ready) toggle.dataset.tooltip = `Install ${full}'s prerequisites in the Layers tab first`;
        const box = document.createElement('input'); box.type = 'checkbox'; box.checked = ready && value.includes(choice); box.disabled = !ready;
        box.addEventListener('change', action(async () => {
          const next = current().filter(item => item !== choice); if (box.checked) next.push(choice);
          const drawing = { skeleton: next.includes('skeleton'), mesh: next.includes('mesh') };
          if (hands?.runtime) { const result = await send('POST', { presetId: hands.presetId, drawing }, '/api/hands/drawing'); hands = { ...hands, ...result, drawing: result.drawing ?? drawing }; }
          else { try { localStorage.setItem('xrb.hands.display', JSON.stringify(next)); } catch { /* storage unavailable */ } }
          render();
        }));
        toggle.append(box, ` ${label}`);
        return toggle;
      }));
      // The skeleton's options apply only while it is displayed.
      const group = root.querySelector('[data-skeleton-group]');
      if (group) { const on = value.includes('skeleton'); group.toggleAttribute('inert', !on); group.classList.toggle('is-disabled', !on); }
    };
    try {
      [hands, layer] = await Promise.all([first, firstMesh.then(snapshot => {
        const selected = snapshot?.choice?.enabled === false ? null : snapshot?.choice?.selected;
        const plugin = selected && snapshot.plugins?.find(p => p.owner === selected.owner && p.id === selected.id);
        return plugin ? { label: plugin.label, short: plugin.label.replace(/\s*hand\s+mesh$/i, '').trim() || plugin.label, ready: !(plugin.setup && (plugin.needsSetup || plugin.setupNeeded)) } : null;
      })]);
    } catch { /* the row still offers the skeleton */ }
    render();
    displayLayer = next => {
      const shown = next ? { label: next.label, short: next.label.replace(/\s*hand\s+mesh$/i, '').trim() || next.label, ready: next.ready } : null;
      if (JSON.stringify(shown) === JSON.stringify(layer)) return;
      layer = shown; render();
    };
  }
  done();
}

export const appInputs = m => logicalInputNames(m.inputs ?? ['mouse', 'keyboard', ...(m.input && m.input !== 'none' ? [m.input] : [])]);

export function currentHandPresetBadge(id, projectId) {
  const value = handPresetStatus.get(id)?.value, run = state.run, live = value?.live;
  const matches = live && (run?.phase === 'running' || run?.phase === 'stopping') && run.projectId === projectId && run.handPresetId === id && run.capture?.epoch === live.runEpoch;
  return handPresetBadge(matches ? live.readiness : value?.readiness, run, projectId, id);
}

export function readHandPresetStatus(snapshot) {
  const live = snapshot.liveMesh;
  return {
    readiness: handPresetReadiness(live ? { ...snapshot, running: false, delivery: null } : snapshot),
    live: live && { runEpoch: live.runEpoch, readiness: handPresetReadiness({ ...snapshot, ...live, problem: null }) },
    packageSupport: snapshot.packageSupport ?? null,
  };
}

export function syncHandPresetBadges(id) {
  // The Settings card draws its own badge from the model: it is drawn again, never edited in place under React.
  refreshSettings();
  for (const badge of document.querySelectorAll('[data-hands-preset-status]')) {
    if (inReactRoot(badge)) continue;
    const presetId = badge.dataset.handsPresetStatus;
    if (id !== undefined && presetId !== id) continue;
    const status = currentHandPresetBadge(presetId, badge.dataset.handsProject);
    const text = status?.label ?? '';
    if (badge.textContent !== text) badge.textContent = text;
    if (badge.hidden !== !text) badge.hidden = !text;
    const classes = `state ${status?.tone ?? 'neutral'}${badge.classList.contains('is-overflow') ? ' is-overflow' : ''}`;
    if (badge.className !== classes) badge.className = classes;
    if (status?.tip && badge.dataset.tooltip !== status.tip) badge.dataset.tooltip = status.tip;
  }
}

/** Reads a preset's readiness at most every few seconds; renders reuse the last value so the badge never flickers. */
export function refreshHandPresetStatus(id) {
  const entry = handPresetStatus.get(id);
  if (!id || entry?.pending || entry && Date.now() - entry.at < 1500) return;
  const request = { ...entry, pending: true };
  handPresetStatus.set(id, request);
  void api('GET', `/api/hands/postprocessing?presetId=${encodeURIComponent(id)}`).then(readHandPresetStatus, () => ({ ...entry?.value, packageSupport: null })).then(value => {
    if (handPresetStatus.get(id) !== request) return;
    handPresetStatus.set(id, { value, at: Date.now(), pending: false });
    syncHandPresetBadges(id);
    const p = selected();
    if (JSON.stringify(value.packageSupport) !== JSON.stringify(entry?.value?.packageSupport) && p?.manifest && projectSurface(p) === 'build' && appHandPresetId(p, p.manifest) === id) renderDetail(true);
  });
}

/** The Hands preset whose facts Settings shows: the app's own while it exists, else the first named one, else Default. */
export function appHandPresetId(p, m) {
  const presets = (p.handPresets ?? []).filter(preset => preset.id !== 'default');
  return presets.some(preset => preset.id === m.handPreset) ? m.handPreset : presets[0]?.id ?? 'default';
}

/** Whether Hand input runs on the app's platform: the server's shared per-platform answer for the app's preset. */
export function appHandAvailability(p, m) {
  const platform = isHeadset(m) ? 'webxr' : 'native';
  const answer = pluginsView()?.handAvailability?.[appHandPresetId(p, m)]?.[platform];
  return { platform, available: !!answer?.available, mismatch: !!answer?.mismatch, reason: answer?.reason ?? '' };
}

/**
 * Whether Hands is an input of the app's platform at all: not where the preset's hands do not run on it (Browser with a
 * native-only preset). A preset that only needs setting up (a provider to choose) keeps its section, where that is done.
 * Until the plugins answer, the last known answer decides, so the section does not show and then vanish on reload.
 */
export const handsRunOnPlatform = (p, m) => !pluginsView() || !appHandAvailability(p, m).mismatch;

/** Hands is offered only where it runs: elsewhere it is not listed at all, and a saved choice stays for the platform that runs it. */
export const handsOffered = (p, m) => !pluginsView() || appHandAvailability(p, m).available;
