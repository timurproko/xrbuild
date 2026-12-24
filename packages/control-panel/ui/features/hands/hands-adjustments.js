import { commitHandsFields } from './hands-commits.js';
import { installNumberSteppers, openColorPopover, closeColorPopover, sentenceText } from '../../design-system/design-system.js';
import { toast, closeToast } from '../../design-system/enhancers/toast.js';
import { drawAdjustmentsForm, drawAdjustmentTabs } from './adjustments.tsx';
import { ADJUST_FIELDS, HANDS_PAGE_PREFIX, adjustField, createAdjustmentsStore, emptyAdjustFields } from '../../state/hands-adjustments-store.ts';
import { HANDS_TAB_KEY } from './hands-tab-memory.js';
export { HANDS_TAB_KEY };

export const linearToHex = rgb => '#' + rgb.map(v => Math.round(255 * (v <= .0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055)).toString(16).padStart(2, '0')).join('');
export const hexToLinear = hex => [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const set = (profile, key, value) => { const parts = key.split('.'); if (parts.length === 2) profile[parts[0]][parts[1]] = structuredClone(value); else profile[key] = structuredClone(value); };
/** What a colour or a programmatic number reports of itself, as a control's reading would. */
const colorReading = hex => ({ text: hex, number: NaN, checked: false, valid: true, message: '' });
const numberReading = value => ({ text: String(value), number: value, checked: false, valid: Number.isFinite(value), message: '' });
const KEYS = ADJUST_FIELDS.map(spec => spec.key);
let mounts = 0;
/**
 * Root-scoped editor. Only finished values enter the serialized revision-safe save path. The form and the dialog's tab
 * strip are React (adjustments.tsx) and draw what this publishes into its store (state/hands-adjustments-store.ts);
 * their controls report edits back through the store's callbacks, so nothing here looks a control up in the page. On the
 * Hands page (`setup`) the tab strip, the Setup panel and the selected tab belong to the page.
 */
export function mountHandAdjustments(root, { load, apply, serialize = operation => operation(), setup = null }) {
  const page = !!setup, prefix = page ? HANDS_PAGE_PREFIX : `hands-adjustments-${++mounts}`, disposers = [];
  const model = createAdjustmentsStore(prefix), document = root.ownerDocument;
  const edits = new Map(), panels = new Map();
  let fields = emptyAdjustFields();
  let state = null, busy = false, disposed = false, failure = null, conflict = null, retryDelivery = false, version = 0, deliveryEpoch = 0, inFlight = null;
  let touched = false, displayToggle = null, copiedColor = '', menuSwatch = null, menuKey = null, menuSerial = 0;
  const publish = (extra = {}) => model.update({ ready: !!state, fields: { ...fields }, ...extra });
  const show = (key, value) => {
    const { kind } = adjustField(key);
    fields[key] = kind === 'checkbox' ? { ...fields[key], checked: !!value, error: '' } : kind === 'color' ? { ...fields[key], text: linearToHex(value), error: '' } : { ...fields[key], text: String(value), slider: Number(value), error: '' };
  };
  const setError = (key, message) => { fields[key] = { ...fields[key], error: message ? sentenceText(message) : '' }; };
  const on = {
    input: (key, reading, source) => { if (source === 'slider') commit(key, reading, source); else edit(key, reading, source); },
    change: (key, reading, source) => commit(key, reading, source),
    enter: (key, reading) => commit(key, reading, 'field'),
    swatch: (key, button) => openSwatch(key, button),
    colorMenu: (key, button, at) => openColorMenu(key, button, at),
    colorAction: action => void colorAction(action),
    hideColorMenu: restoreFocus => hideColorMenu(restoreFocus),
    retry: () => retryNow(),
    discard: () => discardNow(),
    selectTab: key => { touched = true; selectTab(key); },
    // The dialog opens on the first tab as the strip is ordered (tabs can be reordered by drag), not on the one first in markup.
    ordered: keys => { if (!touched && keys.length && keys[0] !== model.model().tab) selectTab(keys[0], true); },
    display: (key, checked) => displayToggle?.(key, checked),
  };
  model.update({ on });
  // An editor with no page strip (the Apps dialog) draws its own, in a host the layout looks through.
  const tabsHost = page ? null : document.createElement('div');
  if (tabsHost) { tabsHost.style.display = 'contents'; disposers.push(drawAdjustmentTabs(tabsHost, prefix, false, model.store)); root.before(tabsHost); }
  disposers.push(drawAdjustmentsForm(root, prefix, page, model.store));
  disposers.push(installNumberSteppers(root));
  const read = (data, key) => key.startsWith('appearance.') ? data.profile.appearance[key.slice(11)] ?? data.appearanceDefaults[key.slice(11)] : key.startsWith('offsetMm.') ? data.profile.offsetMm[key.slice(9)] : data.profile[key];
  const sectionKeys = section => ADJUST_FIELDS.filter(spec => spec.section === section).map(spec => spec.key);
  const defaultValue = key => key.startsWith('appearance.') ? state.appearanceDefaults[key.slice(11)] : key === 'sizeFactor' ? 1 : 0;
  const currentValue = key => edits.has(key) ? edits.get(key).value : read(state, key);
  /** Apply values to one section as one committed edit, like Reset to defaults. */
  function applySection(section, valueFor, saveNow = true) {
    for (const key of sectionKeys(section)) {
      const value = valueFor(key);
      if (value === undefined) continue;
      const previous = edits.get(key), sent = inFlight?.get(key);
      const base = sent && sent.version === previous?.version ? sent.value : previous?.base ?? sent?.value ?? read(state, key);
      edits.set(key, { value: structuredClone(value), base, committed: true, version: ++version });
      show(key, value);
    }
    render(); if (saveNow && !conflict) { failure = null; return flush(); }
  }
  const TOAST_ID = 'hands-adjustments-save';
  let shownToast = '';
  function buttons() {
    root.dataset.dirty = String(edits.size > 0);
    root.dataset.saving = String(busy);
    const text = failure ?? (retryDelivery ? "Couldn't apply to the running app. Retry or rebuild/relaunch." : '');
    // Failures show as a toast with the same Retry / Use saved actions; the inline block stays as their hidden state.
    publish({ recovery: { visible: !!text, text, discard: !!conflict, busy } });
    const shown = text ? `${text}|${!!conflict}|${busy}` : '';
    if (shown === shownToast) return;
    shownToast = shown;
    if (!text) { closeToast(TOAST_ID); return; }
    toast({ id: TOAST_ID, title: 'Hand adjustments', message: text, tone: 'err', timeoutMs: 0,
      actions: [{ label: 'Retry', onClick: () => retryNow() }, ...(conflict ? [{ label: 'Use saved', onClick: () => discardNow() }] : [])] });
  }
  function render() {
    if (state) {
      for (const key of KEYS) {
        if (!edits.has(key)) { show(key, read(state, key)); continue; }
        const value = edits.get(key).value;
        if (adjustField(key).kind === 'number' && Number.isFinite(value)) fields[key] = { ...fields[key], slider: value };
      }
    }
    buttons();
  }
  function refresh(next, { discard: discardEdits = false } = {}) {
    if (disposed || busy) return;
    deliveryEpoch++;
    if (discardEdits) { edits.clear(); failure = conflict = null; }
    const changed = next.revision !== state?.revision;
    state = next; retryDelivery = next.deliveryState === 'failed';
    if (changed || discardEdits) render(); else buttons();
  }
  /** Stages a control's value as an unfinished edit; returns the key it stages. */
  function edit(key, reading, source = 'field') {
    if (!state) return;
    const { kind } = adjustField(key);
    let value = kind === 'checkbox' ? reading.checked : kind === 'color' ? hexToLinear(reading.text) : reading.number;
    const previous = edits.get(key), sent = inFlight?.get(key);
    const base = sent && sent.version === previous?.version ? sent.value : previous?.base ?? sent?.value ?? read(state, key);
    // Opening, cancelling or returning a color preview to its initial swatch preserves exact linear values.
    if (kind === 'color' && reading.text.toLowerCase() === linearToHex(base).toLowerCase()) value = structuredClone(base);
    // The number and its slider follow each other; a half-typed number leaves the slider where it was.
    fields[key] = { ...fields[key], ...(kind === 'number' ? { text: reading.text, ...(source === 'slider' || reading.valid ? { slider: reading.number } : {}) } : kind === 'color' ? { text: reading.text } : { checked: reading.checked }) };
    if (previous && equal(value, previous.value)) { publish(); return key; }
    if (!sent && equal(value, base) && equal(read(state, key), base)) { edits.delete(key); setError(key); buttons(); return key; }
    edits.set(key, { value, base, committed: false, version: ++version });
    setError(key); buttons(); return key;
  }
  function commit(key, reading, source = 'field') {
    const staged = edit(key, reading, source), change = edits.get(staged);
    if (!change) return;
    // The slider's value always fits its number; a typed number carries the browser's verdict on itself.
    if (source === 'field' && !reading.valid) { setError(key, reading.message); publish(); return; }
    change.committed = true;
    if (!conflict) { failure = null; void flush(); }
  }
  let flushing = null;
  function flush(deliveryOnly = false) {
    if (flushing) return flushing;
    flushing = Promise.resolve().then(() => flushNow(deliveryOnly)).then(success => {
      flushing = null;
      if (success && !disposed && [...edits.values()].some(edit => edit.committed)) return flush();
    }, error => { flushing = null; throw error; });
    return flushing;
  }
  async function flushNow(deliveryOnly = false) {
    if (!state || busy || disposed || conflict) return;
    const sent = new Map([...edits].filter(([, edit]) => edit.committed));
    if (!sent.size && !deliveryOnly) return;
    const base = structuredClone(state), changes = {};
    for (const [key, edit] of sent) { set(base.profile, key, edit.base); changes[key] = edit.value; }
    busy = true; inFlight = sent; deliveryEpoch++; buttons();
    let success = false;
    try {
      const result = await serialize(() => commitHandsFields({ base, changes, load: () => load(base.presetId), read,
        save: (current, patch) => {
          if (disposed) throw new Error('Page closed.');
          const profile = structuredClone(current.profile);
          for (const [key, value] of Object.entries(patch)) set(profile, key, value);
          return apply({ presetId: base.presetId, profile, revision: current.revision, registryRevision: current.registryRevision });
        } }));
      if (disposed) return;
      state = result; failure = conflict = null; retryDelivery = result.deliveryState === 'failed';
      for (const [key, edit] of sent) if (edits.get(key)?.version === edit.version) edits.delete(key);
      success = true;
    } catch (error) {
      if (disposed) return;
      conflict = error.current ? error : null;
      if (conflict) {
        const values = error.fields.map(key => `${ADJUST_FIELDS.some(spec => spec.key === key && spec.kind !== 'checkbox') ? adjustField(key).label : key}: ${JSON.stringify(read(error.current, key))}`).join(', ');
        failure = `Changed elsewhere. Saved ${values}. Retry your value or use saved.`;
      } else failure = `Couldn't save adjustments. ${error.message.replace(/;?\s*reload before (saving|applying)/ig, '')}`;
      const named = ADJUST_FIELDS.find(spec => error.message.includes(spec.key)); if (named) setError(named.key, error.message);
    } finally {
      busy = false; inFlight = null; deliveryEpoch++;
      if (!disposed) render();
    }
    return success;
  }
  function retryNow() {
    if (busy) return;
    if (conflict) {
      // The displayed saved values were explicitly reviewed. A newer unseen change still conflicts.
      for (const key of conflict.fields) if (edits.has(key)) edits.get(key).base = read(conflict.current, key);
      conflict = null;
    }
    failure = null; void flush(retryDelivery);
  }
  function discardNow() {
    if (!conflict || busy) return;
    const current = conflict.current;
    for (const key of conflict.fields) edits.delete(key);
    failure = conflict = null; refresh(current); render(); void flush();
  }
  // The shared color popover replaces the browser picker; previews edit, closing commits.
  function openSwatch(key, button) {
    if (!state) return;
    const owner = state.presetId;
    openColorPopover(button, { value: fields[key].text, align: 'end',
      onInput: hex => { if (disposed || state?.presetId !== owner) return; edit(key, colorReading(hex)); },
      onClose: () => { if (!disposed && state?.presetId === owner) commit(key, colorReading(fields[key].text)); } });
  }
  // Right-click a swatch to copy its color or paste one copied from another swatch (or the clipboard).
  function openColorMenu(key, button, at) {
    if (!state) return;
    closeColorPopover(); menuKey = key; menuSwatch = button;
    model.update({ colorMenu: { open: true, x: at.x, y: at.y, serial: ++menuSerial } });
  }
  function hideColorMenu(restoreFocus = false) {
    const swatch = menuSwatch;
    menuSwatch = menuKey = null;
    model.update({ colorMenu: { ...model.model().colorMenu, open: false } });
    if (restoreFocus) swatch?.focus();
  }
  async function colorAction(action) {
    const key = menuKey; hideColorMenu();
    if (!key) return;
    const hex = fields[key].text;
    if (action === 'copy') { copiedColor = hex; await navigator.clipboard?.writeText(hex).catch(() => {}); return; }
    const clip = (await navigator.clipboard?.readText().catch(() => '')) ?? '';
    const text = (/^#?[0-9a-f]{6}$/i.test(clip.trim()) ? clip.trim() : copiedColor).toLowerCase();
    if (!/^#?[0-9a-f]{6}$/.test(text)) return;
    commit(key, colorReading(text.startsWith('#') ? text : `#${text}`));
  }
  // On the Hands page the tab is the page's own state (hands.js); the editor only closes what the old tab opened.
  const closeMenus = () => closeColorPopover();
  function selectTab(key, ordering = false) {
    closeMenus();
    for (const [name, panel] of panels) panel.hidden = name !== key;
    // A strip that is still putting its saved order back publishes from inside React's own commit.
    (ordering ? model.updateLater : model.update)({ tab: key });
  }
  const beforeunload = event => { if (edits.size || busy) { event.preventDefault(); event.returnValue = ''; } };
  addEventListener('beforeunload', beforeunload);
  render();
  // The shared presets menu (hands-presets.js) captures, compares and applies every Transform and Display value.
  const presetApi = {
    presetValues: () => Object.fromEntries(KEYS.map(key => [key, structuredClone(currentValue(key))])),
    presetDefaults: () => Object.fromEntries(KEYS.map(key => [key, defaultValue(key)])),
    matchesPreset: values => Object.entries(values).every(([key, value]) => !KEYS.includes(key) || equal(value, currentValue(key))),
    applyPreset: values => {
      if (!state || document.xrbPanelRestarting) return;
      for (const section of ['geometry', 'appearance']) applySection(section, key => values[key], false);
      if (!conflict) { failure = null; return flush(); }
    },
  };
  return { ...presetApi, get presetReady() { return !!state; }, closeMenus, refresh, markStale() { void load().then(refresh).catch(error => { failure = error.message; buttons(); }); }, reviewToken: () => undefined,
    get dirty() { return edits.size > 0; }, get revision() { return state?.revision; }, get deliveryEpoch() { return deliveryEpoch; }, get prefix() { return prefix; },
    updateDelivery(_text, deliveryState, revision, epoch) {
      if (epoch === deliveryEpoch && revision === state?.revision && !edits.size && !busy) { retryDelivery = deliveryState === 'failed'; buttons(); }
    },
    /** The skeleton's own options apply only while it is displayed. */
    setSkeletonOptionsEnabled(enabled) { model.update({ skeletonOn: !!enabled }); },
    /** The preset's mesh colour (`#rrggbb`) and brightness, edited from the Layers card: staged like any field, and saved when `commit`. */
    setMeshAppearance({ color, brightness }, commitNow = false) {
      if (!state) return;
      for (const [key, reading] of [['appearance.meshColorLinear', colorReading(color)], ['appearance.meshBrightness', numberReading(brightness)]]) commitNow ? commit(key, reading) : edit(key, reading);
    },
    /** A tab of the host's own after `after`, whose panel the host owns: its `hidden` follows the selected tab. Returns the tab's dot control. */
    addTab({ key, label, panel, after = 'appearance' }) {
      const panelId = panel.id ||= `${prefix}-panel-${key}`;
      panels.set(key, panel); panel.hidden = model.model().tab !== key;
      model.update({ extraTabs: [...model.model().extraTabs, { key, label, after, panelId }] });
      return { tabId: `${prefix}-tab-${key}`, setDot: (dot, text = '') => model.update({ dots: { ...model.model().dots, [key]: dot ? { dot, label: text } : undefined } }) };
    },
    /** The dialog's Display switches at the top of the Display tab; `toggle(key, checked)` takes a person's choice. */
    setDisplay(choices, toggle) { displayToggle = toggle; model.update({ display: choices }); },
    dispose() { disposed = true; closeToast(TOAST_ID); removeEventListener('beforeunload', beforeunload); closeColorPopover(); tabsHost?.remove(); disposers.reverse().forEach(fn => fn()); root.replaceChildren(); } };
}
