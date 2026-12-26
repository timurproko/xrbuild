import { installNumberSteppers } from '../../design-system/design-system.js';
import { pendingState } from '../../shared/models/pending-state.js';
import { drawPostprocessingForm } from './postprocessing.tsx';
import { createLayerStore } from '../../state/hands-layer-store.ts';
import { isPanelUnavailable } from '../../shared/panel-availability.js';
import { openMeshSetup } from './hands-mesh-setup.js';
import { handMeshDisplayName } from '../../shared/hand-mesh-name.js';
import { handsActivity } from './hands-activity.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
const key = p => p ? `${p.owner}/${p.id}` : '';
const identity = value => value ? { owner: value.slice(0, value.lastIndexOf('/')), id: value.slice(value.lastIndexOf('/') + 1) } : null;
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
async function request(method, body, suffix = '') {
  const res = await fetch(`/api/hands/postprocessing${suffix}`, { method, cache: 'no-store', ...(body ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const error = new Error(data.error ?? 'Post-processing request failed'); error.status = res.status; throw error; }
  return data;
}
/**
 * Independent root and revision-safe editor. Preview, persistence and runtime evidence are separate. `title` names the card from the plugin label.
 * `jointAxes` draws the card's Show row with a Joint axes checkbox, which this editor never reads or saves.
 * The card is React's: the editor publishes what it shows into a store and takes edits back through the store's callbacks.
 * `onState` hears every change of what the section offers or shows (the layers tab keeps its picker and cards in step with it).
 */
export function mountHandsPostprocessing(root, { load = presetId => request('GET', null, presetId ? `?presetId=${encodeURIComponent(presetId)}` : ''), save = body => request('PUT', body), retry = body => request('POST', body, '/retry'), pollMs = 1000, onLayer = () => {}, onActivity = () => {}, serialize = operation => operation(), correction = false, swatchId, title = correction ? label => label : handMeshDisplayName, jointAxes = false, onState = () => {}, onCollapse = () => {} } = {}) {
  root.hidden = true;
  const toastId = correction ? 'hands-correction' : 'hands-postprocessing';
  const layer = createLayerStore(correction ? 'correction' : 'mesh', swatchId, jointAxes);
  // While the panel reloads nothing is queued: each entry point to a write returns here, so resuming sends nothing (panel-away.js).
  const away = () => !!root.ownerDocument.xrbPanelRestarting;
  // A preset is being chosen: an action taken now would capture the old preset's identity, so the layer controls take none until the chosen one is shown.
  const paused = () => away() || !!root.ownerDocument.xrbHandsSwitching;
  let shownProblem = '', cardElement = null;
  // What the card shows besides the settings, which are worked out from the state each time (see view()).
  const draft = {
    shown: false, title: '', prerequisite: false, off: false, badge: { label: 'Ready', tone: 'ok', prerequisite: false, hidden: true },
    install: { hidden: true, disabled: false }, deliveryRetry: { hidden: true, disabled: true }, layerSwitch: { on: false, disabled: false, pending: false },
    readiness: '', runtime: '', recovery: { message: '', discard: false, busy: false },
  };
  const document = root.ownerDocument, errors = new Map(), sliders = new Map(), events = new AbortController(), edits = new Map();
  let snapshot = null, selected = '', disposed = false, busy = false, reading = false, epoch = 0, version = 0, installing = false;
  let failure = null, conflict = null, cardHidden = true, drawn = '', forced = false;
  let delivery = null, observedRun = null, highestGeneration = -1, retrying = false, deliveryFailure = null;
  const retiredRuns = new Set();
  const needsInstall = p => !!(p?.setup && (p.needsSetup || p.setupNeeded));
  /** The settings the chosen plugin declares, each with what its control shows. */
  function view() {
    const p = snapshot ? plugin() : null, settings = p?.declaration.settings ?? [], prerequisite = needsInstall(p);
    const values = Object.fromEntries(settings.map(f => {
      const edit = edits.get(editKey(selected, f.key)), value = edit ? edit.value : valueAt(snapshot, selected, f.key);
      if (Number.isFinite(value)) sliders.set(f.key, value);
      return [f.key, { text: f.type === 'boolean' ? '' : String(edit?.raw ?? value ?? ''), slider: sliders.get(f.key) ?? '', checked: f.type === 'boolean' && !!value,
        disabled: !(p.available || p.needsSetup) || !!snapshot.problem || prerequisite && f.key !== p.setupNeeded?.setting, error: errors.get(f.key) ?? '' }];
    }));
    return { settingsKey: JSON.stringify([selected, snapshot ? schema(snapshot, selected) : null]), settings, values };
  }
  /** Publishes the card when something it shows changed; `forced` puts back values a refused edit left in a control. */
  function draw() {
    const next = { ...draft, ...view() }, same = JSON.stringify(next);
    if (!forced && same === drawn) return;
    forced = false; drawn = same; layer.update(next); onState();
  }
  // The layer switch moves and locks on click, the badge follows the request, and it unlocks once the saved state matches.
  const layerSwitch = (() => {
    const state = pendingState();
    const commit = next => {
      if (paused()) throw new Error(away() ? 'The panel is restarting' : 'A preset is being chosen');
      const presetId = snapshot?.presetId;
      epoch++; // Capture the originating preset before waiting for another editor's write.
      return serialize(async () => {
        if (disposed) return;
        const current = await load(presetId), target = key(current.choice?.selected);
        if (disposed) return;
        if (presetId !== current.presetId) throw new Error('Hand preset was deleted or changed; reload before saving');
        if (!target) throw new Error('No layer is selected');
        const values = current.choice?.settings?.[target]?.values ?? {};
        const result = await save({ presetId, selected: identity(target), enabled: next, values, revision: current.revision, registryRevision: current.registryRevision });
        if (!disposed) { failure = null; epoch++; incorporate({ ...current, ...result }); }
      });
    };
    return {
      get pending() { return state.pending; },
      async toggle(next) {
        if (!state.request(next)) { forced = true; draw(); return; }
        if (!disposed) render();
        try { await commit(next); }
        catch (error) {
          // Failed: back to the last confirmed side, unlocked, and the person is told why.
          state.fail(); if (!disposed) render();
          if (!disposed && !isPanelUnavailable(error)) { failure = `Couldn't switch the layer. ${error.message}`; buttons(); }
        }
      },
      /** The side to present: a pending request stays shown and locked until the confirmed state reaches it. */
      sync(value) {
        const next = state.sync(value);
        if (next.settled && !disposed) render();
        return next.value;
      },
    };
  })();
  const plugin = (data = snapshot, id = selected) => data?.plugins.find(p => key(p) === id);
  const schema = (data, id) => { const p = plugin(data, id); return p ? JSON.stringify([p.declaration.settingsVersion, p.declaration.settings]) : null; };
  const valueAt = (data, id, field) => {
    const p = plugin(data, id), f = p?.declaration.settings.find(f => f.key === field), stored = data?.choice?.settings?.[id];
    return stored && p && stored.version === p.declaration.settingsVersion && Object.hasOwn(stored.values, field) ? stored.values[field] : f?.default;
  };
  const editKey = (id, field) => `${id}#${field}`;
  function buttons() {
    root.dataset.dirty = String(edits.size > 0); root.dataset.saving = String(busy || layerSwitch.pending !== null);
    const problem = failure ?? snapshot?.problem ?? '';
    // Problems show as a toast with Retry (and Use saved after a conflict); the inline recovery block stays hidden.
    draft.recovery = { message: problem, discard: !!conflict, busy };
    const key = `${problem}|${!!conflict}`;
    if (key !== shownProblem) {
      shownProblem = key;
      if (!problem) closeToast(toastId);
      else toast({ title: title(plugin()?.label ?? 'Mesh'), message: problem, tone: 'err', id: toastId, actions: [
        { label: 'Retry', sendsToPanel: true, holdWhile: paused, onClick: retrySave }, ...(conflict ? [{ label: 'Use saved', onClick: discardSaved }] : [])] });
    }
    renderRuntime();
  }
  function render(force = false) {
    if (force) forced = true;
    if (!snapshot || disposed) { buttons(); return; }
    root.hidden = !snapshot.plugins.length;
    const p = plugin();
    for (const f of p?.declaration.settings ?? []) { const edit = edits.get(editKey(selected, f.key)); errors.set(f.key, edit?.invalid ? edit.message : ''); }
    cardHidden = !selected;
    draft.shown = !cardHidden;
    draft.title = p ? title(p.label) : (selected ? `${selected} (missing)` : '');
    // Like Build prerequisites: a small Install while setup is missing, Ready once the plugin can run.
    // Install shows while the runtime is missing, or while the current settings need another declared runtime (GPU).
    // While a prerequisite is missing only Install acts; the setting that asks for it stays editable, so it can be switched back.
    const prerequisite = needsInstall(p);
    draft.install = { hidden: !prerequisite, disabled: installing };
    draft.prerequisite = prerequisite;
    // The Display widget offers the layer only once its prerequisites are installed.
    onLayer(p && (layerSwitch.pending ?? snapshot.choice?.enabled !== false) ? { label: p.label, ready: !prerequisite } : null);
    // The switch shows the saved state; off keeps the layer and its settings but runs nothing.
    const shownOn = layerSwitch.sync(snapshot.choice?.enabled !== false);
    draft.layerSwitch = { on: shownOn, disabled: busy || prerequisite || !selected || key(snapshot.choice?.selected) !== selected || !!snapshot.problem, pending: layerSwitch.pending !== null };
    draft.off = !shownOn;
    const stored = snapshot.choice?.settings?.[selected];
    draft.readiness = selected && !p?.available && !p?.needsSetup ? p?.reason ?? 'Selected plugin is missing.'
      : stored && stored.version !== p?.declaration.settingsVersion ? 'Saved settings schema changed. Review defaults with Reset to defaults.' : '';
    buttons();
  }
  function acceptDelivery(data) {
    const next = data.delivery;
    if (!next) {
      if (observedRun) retiredRuns.add(observedRun);
      observedRun = null; highestGeneration = -1; delivery = null; deliveryFailure = null; return;
    }
    if (typeof next.runId !== 'string' || !next.runId || !Number.isSafeInteger(next.requestedGeneration) || next.requestedGeneration < 0) { delivery = null; return; }
    if (retiredRuns.has(next.runId)) return;
    if (next.runId !== observedRun) {
      if (observedRun) retiredRuns.add(observedRun);
      observedRun = next.runId; highestGeneration = -1;
    }
    if (!Number.isSafeInteger(next.requestedGeneration) || next.requestedGeneration < highestGeneration) return;
    if (next.requestedGeneration > highestGeneration || next.phase !== 'Failed') deliveryFailure = null;
    highestGeneration = next.requestedGeneration; delivery = next;
  }
  function renderRuntime() {
    const d = delivery;
    let text = '', state = 'saved';
    const pending = [...edits.values()].some(edit => edit.committed);
    const chosen = snapshot?.choice?.selected;
    const matches = d && d.runId === observedRun && d.savedRevision === snapshot?.revision
      && d.owner === (chosen?.owner ?? null) && d.id === (chosen?.id ?? null);
    const legacy = !correction && !!selected && (plugin()?.declaration.version !== 2 || !plugin()?.declaration.capabilities?.includes('live-configure-v1'));
    if (snapshot?.problem) { state = 'unknown'; }
    else if (busy || pending) { text = busy ? 'Saving…' : 'Not yet saved.'; state = 'saving'; }
    else if (retrying) { text = 'Applying…'; state = 'applying'; }
    else if (deliveryFailure) { text = deliveryFailure; state = 'failed'; }
    else if (d?.phase === 'Failed') { text = `Failed: ${d.reason || 'Post-processing could not be applied.'}`; state = 'failed'; }
    else if (d && (legacy || /rebuild|relaunch|unsupported/i.test(d.reason ?? ''))) { text = d.reason || 'Saved; rebuild/relaunch for live configuration.'; state = 'unsupported'; }
    else if (d?.phase === 'Preparing') {
      text = 'Preparing'; state = 'preparing';
      if (Number.isFinite(d.progress) && d.progress >= 0 && d.progress <= 1) text += ` · ${Math.round(d.progress * 100)}%`;
    } else if (matches && d.phase === 'Ready' && Number.isSafeInteger(d.appliedGeneration) && d.requestedGeneration > 0 && d.appliedGeneration === d.requestedGeneration) {
      text = 'Applied'; state = 'applied';
    } else if ((d && d.phase !== 'Stopped') || snapshot?.running) { text = 'Saved; application not confirmed.'; state = 'applying'; }
    // While the layer only waits for Install, the header says so; no extra status line.
    if (plugin()?.needsSetup && state !== 'saving') text = '';
    // The layer badge carries the live state; the line below only explains a failure or an unsupported change.
    const p = plugin();
    const percent = /(\d+)%/.exec(text)?.[1];
    // Shown from the first render, also while a layer choice saves, so Install never appears before its badge.
    const prerequisite = needsInstall(p);
    // While the switch waits, the badge already names the requested state.
    const requested = layerSwitch.pending, on = requested ?? snapshot?.choice?.enabled !== false;
    const [label, tone] = prerequisite ? ['Prerequisite', 'busy'] : !p?.available ? ['', ''] : !on ? ['Off', 'neutral'] : requested === true ? ['Starting', 'busy'] : state === 'preparing' ? [percent ? `Preparing ${percent}%` : 'Preparing', 'busy']
      : state === 'applying' ? ['Starting', 'busy'] : state === 'applied' ? ['Running', 'ok'] : state === 'failed' ? ['Failed', 'err']
      : state === 'saving' ? ['Saving', 'neutral'] : ['Ready', 'neutral'];
    // The Layers tab's dot follows this chip.
    draft.badge = { label, tone, prerequisite: label === 'Prerequisite', hidden: !label || cardHidden };
    // The layer's state (Ready, Preparing, Running, Failed…) shows after its name in the viewport's Display box.
    const shown = !cardHidden && p && label;
    onActivity(shown ? { text: label, tone } : null);
    // Details go to the console's Logs (source Hands) under the plugin's name; the card only shows the badge.
    const logged = state === 'preparing' ? 'Preparing' : state === 'applied' ? 'Running' : state === 'applying' ? 'Starting' : ['failed', 'unsupported'].includes(state) ? text : '';
    if (p && logged && !cardHidden) handsActivity(logged, { subject: correction ? p.label.split(/\s+/)[0] : title(p.label), level: state === 'failed' ? 'err' : state === 'unsupported' ? 'warn' : 'info' });
    draft.runtime = text; root.dataset.meshState = state;
    // Install, not Retry, while a runtime is missing
    draft.deliveryRetry = { hidden: !d || state !== 'failed' || prerequisite, disabled: busy || retrying || pending || !!snapshot?.problem };
    draw();
  }
  function incorporate(data) {
    // Public refresh and request epochs both fence a retired owner; generations are ordered only within a run.
    if (data.delivery && retiredRuns.has(data.delivery.runId)) return;
    snapshot = structuredClone(data);
    if (!edits.has('$selection')) selected = key(snapshot.choice?.selected);
    acceptDelivery(snapshot); render();
  }
  function refresh(data, { discard: discardEdits = false } = {}) {
    if (disposed || busy || !discardEdits && snapshot?.presetId && data.presetId !== snapshot.presetId) return;
    epoch++;
    if (discardEdits) { edits.clear(); failure = conflict = null; }
    incorporate(data);
  }
  async function read(discardEdits = false) {
    if (disposed || busy || reading || retrying || layerSwitch.pending !== null) return;
    reading = true; const token = ++epoch;
    try {
      const data = await load();
      if (!disposed && token === epoch && !busy && (!snapshot?.presetId || data.presetId === snapshot.presetId)) {
        if (discardEdits) { edits.clear(); failure = conflict = null; }
        incorporate(data);
      }
    } catch (error) {
      // A restarting panel is not a failure: the page reloads when it returns.
      if (isPanelUnavailable(error)) return;
      if (!disposed && token === epoch) { failure = error.message; delivery = null; if (!snapshot) root.hidden = false; buttons(); }
    }
    finally { reading = false; }
  }
  function editField(name, read, committed = false) {
    if (paused()) { render(true); return; }
    if (!snapshot || snapshot.problem || !(plugin()?.available || plugin()?.needsSetup)) return;
    const id = selected, f = plugin().declaration.settings.find(f => f.key === name); if (!f) return;
    const value = f.type === 'boolean' ? read.checked : f.type === 'number' ? read.number : read.text;
    const idKey = editKey(id, name), previous = edits.get(idKey), invalid = !read.valid;
    if (!previous && equal(value, valueAt(snapshot, id, name)) && !invalid) return;
    if (!previous || !equal(previous.value, value) || previous.raw !== read.text) {
      edits.set(idKey, { id, name, base: previous?.base ?? valueAt(snapshot, id, name), value, raw: f.type === 'number' ? read.text : undefined, message: read.message,
        schema: previous?.schema ?? schema(snapshot, id), selectionBase: previous?.selectionBase ?? key(snapshot.choice?.selected), committed: false, invalid, version: ++version });
    }
    const edit = edits.get(idKey);
    if (committed && !invalid) edit.committed = true;
    errors.set(name, committed && invalid ? read.message : ''); buttons();
    if (committed && !invalid && !conflict) { failure = null; void flush(); }
  }
  /** A layer picked (or none, `''`): the choice is saved like any edit. */
  function choose(next) {
    if (!snapshot || snapshot.problem || disposed) return;
    if (paused()) { render(true); return; }
    const previous = edits.get('$selection');
    next = next || '';
    if (next === selected) return;
    selected = next;
    edits.set('$selection', { base: previous?.base ?? key(snapshot.choice?.selected), value: next, committed: true, version: ++version });
    render(); if (!conflict) { failure = null; void flush(); }
  }
  const makeConflict = (current, sent, keys, reason = 'Changed elsewhere.') => {
    const error = new Error(reason); error.current = current; error.keys = keys; error.sent = sent; return error;
  };
  let flushing = null;
  function flush() {
    if (flushing) return flushing;
    flushing = Promise.resolve().then(flushNow).then(success => {
      flushing = null;
      if (success && !disposed && [...edits.values()].some(edit => edit.committed)) return flush();
    }, error => { flushing = null; throw error; });
    return flushing;
  }
  async function flushNow() {
    if (disposed || busy || conflict || !snapshot || snapshot.problem || away()) return;
    // A settings PUT also selects its plugin. Drain completed settings before the final queued selection,
    // keeping that selection intention separate so None/another plugin cannot strand an earlier commit.
    const target = [...edits.values()].find(edit => edit.committed && edit.id)?.id ?? selected;
    const selectionReady = target === selected && ![...edits.values()].some(edit => edit.committed && edit.id && edit.id !== target);
    const sent = new Map([...edits].filter(([name, edit]) => edit.committed && (name === '$selection' ? selectionReady : edit.id === target)));
    if (!sent.size) return;
    const presetId = snapshot.presetId;
    busy = true; epoch++; deliveryFailure = null; buttons(); let success = false;
    const commit = async () => {
      for (let attempt = 0; attempt < 3; attempt++) {
        const current = await load(presetId); if (disposed) return;
        if (presetId !== current.presetId) throw new Error('Hand preset was deleted or changed; reload before saving');
        if (current.problem) throw new Error(current.problem);
        const selection = sent.get('$selection'), savedSelection = key(current.choice?.selected);
        const conflicts = [...sent].filter(([name, edit]) => name === '$selection'
          ? savedSelection !== edit.base && savedSelection !== edit.value
          : schema(current, target) !== edit.schema || savedSelection !== (selection ? selection.base : edit.selectionBase) && savedSelection !== target
            || !equal(valueAt(current, target, edit.name), edit.base) && !equal(valueAt(current, target, edit.name), edit.value)).map(([name]) => name);
        if (conflicts.length) throw makeConflict(current, sent, conflicts);
        const p = plugin(current, target);
        if (target && !p?.available && !p?.needsSetup) throw makeConflict(current, sent, [...sent.keys()], p?.reason ?? 'Selected plugin is unavailable.');
        const stored = current.choice?.settings?.[target];
        const needsReview = p && stored && (stored.version !== p.declaration.settingsVersion || Object.keys(stored.values).some(name => !p.declaration.settings.some(f => f.key === name)));
        if (needsReview && ![...sent.values()].every(edit => edit.reviewed)) throw makeConflict(current, sent, [...sent.keys()], 'Saved settings schema changed.');
        const values = Object.fromEntries((p?.declaration.settings ?? []).map(f => [f.key, valueAt(current, target, f.key)]));
        for (const [name, edit] of sent) if (name !== '$selection') values[edit.name] = edit.value;
        // Equivalent Enter/change or a value changed back while queued needs no duplicate PUT.
        const same = savedSelection === target && (!target || stored?.version === p.declaration.settingsVersion
          && Object.keys(stored.values).length === Object.keys(values).length && Object.entries(values).every(([name, value]) => equal(stored.values[name], value)))
          && [...sent].every(([name, edit]) => name === '$selection' || equal(valueAt(current, target, edit.name), edit.value));
        let result;
        try {
          if (disposed) return;
          result = same ? current : { ...current, ...await save({ presetId, selected: identity(target), values, revision: current.revision, registryRevision: current.registryRevision }) };
        } catch (error) {
          if (error.status === 409 && /profile changed|providers changed|mesh plugins changed/i.test(error.message) && attempt < 2) continue;
          throw error;
        }
        if (disposed) return;
        for (const [name, edit] of sent) {
          const latest = edits.get(name);
          if (latest?.version === edit.version) edits.delete(name);
          else if (latest) { latest.base = edit.value; if (name !== '$selection') latest.selectionBase = target; }
        }
        // Intermediate writes are our own selection transitions, not foreign selection conflicts.
        for (const [name, edit] of edits) {
          if (sent.has(name)) continue;
          if (name === '$selection' && edit.base === savedSelection) edit.base = target;
          else if (name !== '$selection' && edit.selectionBase === savedSelection) edit.selectionBase = target;
        }
        failure = conflict = null; incorporate(result); success = true; break;
      }
    };
    try { await serialize(commit); }
    catch (error) {
      if (disposed || isPanelUnavailable(error)) return;
      conflict = error.current ? error : null;
      const savedKey = key(error.current?.choice?.selected);
      const savedLayer = plugin(snapshot, savedKey);
      const saved = conflict?.keys.map(name => name === '$selection' ? `Hand mesh: ${savedLayer ? title(savedLayer.label) : savedKey || 'None'}`
        : `${error.sent.get(name).name}: ${JSON.stringify(valueAt(error.current, error.sent.get(name).id, error.sent.get(name).name))}`).join(', ');
      failure = conflict ? `${error.message} Saved ${saved}. Retry your value or use saved.` : `Couldn't save post-processing. ${error.message}`;
    } finally {
      busy = false;
      if (!disposed) render();
    }
    return success;
  }
  function retrySave() {
    if (busy || disposed || paused()) return;
    if (conflict) {
      for (const name of conflict.keys) {
        const edit = edits.get(name); if (!edit) continue;
        edit.reviewed = true;
        if (name === '$selection') edit.base = key(conflict.current.choice?.selected);
        else {
          if (!plugin(conflict.current, edit.id)?.declaration.settings.some(f => f.key === edit.name)) { failure = 'Setting is no longer declared. Use saved to review.'; buttons(); return; }
          edit.base = valueAt(conflict.current, edit.id, edit.name); edit.schema = schema(conflict.current, edit.id); edit.selectionBase = key(conflict.current.choice?.selected);
        }
      }
      snapshot = conflict.current; conflict = null;
    }
    failure = null; buttons();
    if (snapshot && [...edits.values()].some(edit => edit.committed)) void flush(); else void read();
  }
  async function retryDelivery() {
    if (busy || retrying || disposed || away() || !snapshot || !delivery || draft.deliveryRetry.disabled) return;
    const expected = { runId: delivery.runId, revision: snapshot.revision, generation: delivery.requestedGeneration };
    const token = ++epoch; retrying = true; deliveryFailure = null; buttons();
    try {
      const current = await load();
      if (disposed || token !== epoch) return;
      if (current.revision !== expected.revision || current.delivery?.runId !== expected.runId || current.delivery?.requestedGeneration !== expected.generation) {
        incorporate(current); deliveryFailure = 'Run or saved configuration changed. Review current status before Retry.'; return;
      }
      incorporate(current);
      if (current.delivery.phase !== 'Failed') return;
      const result = await retry({ presetId: snapshot?.presetId, runId: expected.runId, revision: expected.revision });
      if (disposed || token !== epoch) return;
      if (result.delivery?.runId !== expected.runId || result.delivery?.savedRevision !== expected.revision) {
        deliveryFailure = 'Run or saved configuration changed. Review current status before Retry.'; return;
      }
      acceptDelivery(result);
    } catch (error) { if (!disposed && token === epoch && !isPanelUnavailable(error)) deliveryFailure = `Couldn't apply post-processing. ${error.message}`; }
    finally { retrying = false; if (!disposed) buttons(); }
  }
  async function installPrerequisite() {
    const p = plugin(); if (!p || installing) return;
    installing = true; buttons(); render();
    try { if (await openMeshSetup({ owner: p.owner, label: p.label, start: true })) await read(); }
    finally { installing = false; render(); }
  }
  function discardSaved() {
    if (!conflict || busy) return;
    const current = conflict.current;
    for (const name of conflict.keys) edits.delete(name);
    // Use saved resolves the local conflict; other pending edits wait for a fresh action once the panel is back.
    failure = conflict = null; incorporate(current); if (!paused()) void flush();
  }
  layer.update({ on: {
    input: (name, read) => editField(name, read), change: (name, read) => editField(name, read, true), enter: (name, read) => editField(name, read, true),
    toggle: next => { void layerSwitch.toggle(next); }, remove: () => choose(''), install: () => { void installPrerequisite(); }, deliveryRetry: () => { void retryDelivery(); },
    retry: retrySave, discard: discardSaved, collapse: onCollapse, card: element => { cardElement = element; },
  } });
  // The number steppers of the settings and of the mesh brightness are the design system's.
  const stepperDispose = installNumberSteppers(root);
  const disposeForm = drawPostprocessingForm(root, correction, swatchId, jointAxes, layer.store);
  const on = (element, name, listener, options = {}) => element.addEventListener(name, listener, { ...options, signal: events.signal });
  on(document.defaultView, 'beforeunload', event => { if (edits.size || busy) { event.preventDefault(); event.returnValue = ''; } });
  const timer = pollMs ? setInterval(() => { void read(); }, pollMs) : null;
  void read();
  // Shared presets: the chosen layer and its settings. Defaults keep the layer and restore its declared values.
  // Applying values is an explicit replacement of the local draft, unlike a passive poll or save completion.
  const meshSettings = (id = selected) => plugin(snapshot, id)?.declaration.settings ?? [];
  const meshValue = (id, name) => edits.get(editKey(id, name))?.value ?? valueAt(snapshot, id, name);
  function applyMeshSettings(values) {
    for (const f of meshSettings()) {
      if (!Object.hasOwn(values, f.key)) continue;
      const idKey = editKey(selected, f.key), previous = edits.get(idKey);
      edits.set(idKey, { id: selected, name: f.key, base: previous?.base ?? valueAt(snapshot, selected, f.key), value: structuredClone(values[f.key]),
        schema: previous?.schema ?? schema(snapshot, selected), selectionBase: previous?.selectionBase ?? key(snapshot.choice?.selected), committed: true, reviewed: true, version: ++version });
    }
  }
  const presetApi = {
    presetValues: () => ({ layer: selected, settings: Object.fromEntries(meshSettings().map(f => [f.key, structuredClone(meshValue(selected, f.key))])) }),
    presetDefaults: () => ({ settings: Object.fromEntries(meshSettings().map(f => [f.key, f.default])) }),
    matchesPreset: values => (!Object.hasOwn(values, 'layer') || values.layer === selected)
      && Object.entries(values.settings ?? {}).every(([name, value]) => !meshSettings().some(f => f.key === name) || equal(value, meshValue(selected, name))),
    applyPreset(values) {
      if (!snapshot || snapshot.problem || disposed || paused()) return;
      if (Object.hasOwn(values, 'layer') && values.layer !== selected) choose(values.layer ?? '');
      if (values.settings && selected && (plugin()?.available || plugin()?.needsSetup)) applyMeshSettings(values.settings);
      render(); if (!conflict) { failure = null; return flush(); }
    },
  };
  /** What the layers tab needs of this section: the layers it offers, the one chosen, and whether its card shows. */
  const listing = () => ({ keys: snapshot ? snapshot.plugins.map(key) : [], labels: snapshot ? Object.fromEntries(snapshot.plugins.map(p => [key(p), p.label])) : {}, selected, visible: !root.hidden, cardShown: !root.hidden && !cardHidden, gripHidden: layer.model().gripHidden });
  const patchLayer = (patch, force = false) => { const model = layer.model(); if (force || Object.entries(patch).some(([name, value]) => JSON.stringify(model[name]) !== JSON.stringify(value))) layer.update(patch); };
  return { ...presetApi, listing, choose, get dirty() { return edits.size > 0; }, get saving() { return busy || layerSwitch.pending !== null; },
    get prerequisite() { return !!draft.badge.prerequisite && !draft.badge.hidden && !root.hidden; },
    /** The card's fold, grip and drag marks, which the layers tab owns. */
    setChrome: patchLayer, cardRect: () => cardElement?.getBoundingClientRect() ?? null,
    /** What the hosting page owns on the card: its handlers (`brightness`, `swatch`, `axes`), the mesh colour and brightness, a skeleton layer's swatch colour, the Joint axes box. */
    setHost: host => layer.update({ host: { ...layer.model().host, ...host } }),
    /** `force` redraws even when nothing changed, which puts back what a refused edit left in the controls. */
    setAppearance: (appearance, force = false) => patchLayer({ appearance: { ...layer.model().appearance, ...appearance } }, force),
    setSwatch: color => patchLayer({ swatch: { color } }),
    setAxes: axes => patchLayer({ axes: { ...layer.model().axes, ...axes } }),
    get presetReady() { return !!snapshot && !snapshot.problem; }, refresh, reload: () => { void read(true); }, dispose() {
    if (disposed) return;
    disposed = true; epoch++; if (timer) clearInterval(timer); events.abort(); stepperDispose(); disposeForm();
  } };
}
