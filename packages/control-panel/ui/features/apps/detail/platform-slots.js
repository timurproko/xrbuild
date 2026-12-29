import { pluginsView } from '../loading.js';
import { PLATFORM_SLOT_MAPPING } from '../../../shared/models/platform-declarations.ts';
import { platformChoices } from '../../../shared/models/platform-choice.ts';
import { sizePairedPlatformSlots } from '../platform-slot-width.ts';
import { refreshWorkflow } from '../workflow.js';
import { isPlatformTabSurface, platformOrderSurface, platformOrderAfterDrop, orderedPlatformChoices } from '../../../shared/models/platform-order.ts';
import { horizontalDropSlot, unchangedHorizontalDrop } from '../../../design-system/enhancers/horizontal-drop.js';
import { state } from '../core.js';
import { busyFields } from '../api.js';
import { handsOffered, appInputs } from './hand-adjust.js';
import { selected } from './project-basics.js';
import { projectSurface } from './surface.js';
import { platformFlow } from '../detail.js';

/** The inputs the platform's Input field shows: a saved Hands choice the platform cannot run is not one of them. */
export const offeredInputs = (p, m) => { const offered = handsOffered(p, m); return appInputs(m).filter(v => offered || v !== 'hand'); };

export const platformSlotMapping = () => pluginsView()?.platformSlotMapping ?? PLATFORM_SLOT_MAPPING;

export function syncPlatformSlotWidths() {
  const p = selected(), group = document.querySelector('#settings .platform-options');
  if (!p?.manifest || !group) return;
  const labels = Object.assign({}, ...['display', 'build'].map(surface => platformChoices(p.manifest, pluginsView(), surface).labels));
  sizePairedPlatformSlots(group, platformSlotMapping(), Object.fromEntries(Object.entries(labels).map(([id, label]) => [id, String(label).replace(/ \(unavailable\)$/, '')])));
}

/** The saved platform order changed: the card is drawn again in it, and a focused tab keeps its focus. */
export function syncPlatformOrder() {
  const focused = document.activeElement;
  refreshWorkflow();
  if (focused?.isConnected && document.activeElement !== focused) focused.focus({ preventScroll: true });
}

/** Native platform drag visuals, shared horizontal geometry, and an immediate anywhere drop. */
export function wirePlatformDrag(group) {
  let dragged = null, dragSurface = null;
  const buttons = () => [...group.querySelectorAll('button[data-choice]')];
  const clear = () => group.querySelectorAll('.drop-before,.drop-after').forEach(button => button.classList.remove('drop-before', 'drop-after'));
  const resolveGroup = () => {
    const p = selected();
    if (!p?.manifest || platformOrderSurface(projectSurface(p)) !== dragSurface) return false;
    if (group.isConnected && group.contains(dragged)) return true;
    const next = document.querySelector('#settings .platform-options');
    const replacement = [...(next?.querySelectorAll('button[data-choice]') ?? [])].find(button => button.dataset.choice === dragged?.dataset.choice);
    if (!replacement) return false;
    dragged.classList.remove('dragging'); clear(); group = next; dragged = replacement; dragged.classList.add('dragging');
    return true;
  };
  const end = () => {
    dragged?.classList.remove('dragging'); dragged = null; dragSurface = null; clear();
    document.removeEventListener('dragenter', enter, true); document.removeEventListener('dragover', over, true);
    document.removeEventListener('drop', drop, true); document.removeEventListener('dragend', end, true);
    document.removeEventListener('keydown', cancel, true); window.removeEventListener('blur', end);
  };
  const enter = event => { if (dragged) { event.preventDefault(); if (event.dataTransfer) event.dataTransfer.dropEffect = 'move'; } };
  const over = event => {
    if (!dragged) return;
    if (!resolveGroup()) { end(); return; }
    enter(event); clear();
    const slot = horizontalDropSlot(buttons(), event.clientX);
    if (slot && !unchangedHorizontalDrop(buttons(), dragged, slot)) slot.tab.classList.add(`drop-${slot.where}`);
  };
  const drop = event => {
    if (!dragged) return;
    event.preventDefault(); event.stopPropagation();
    if (!resolveGroup()) { end(); return; }
    const from = dragged, surface = dragSurface, items = buttons(), slot = horizontalDropSlot(items, event.clientX);
    const changed = group.isConnected && slot && !unchangedHorizontalDrop(items, from, slot);
    const focused = document.activeElement;
    if (changed) group.insertBefore(from, slot.where === 'before' ? slot.tab : slot.tab.nextSibling);
    end(); // Clear immediately, even before the native dragend and before a pending save can resolve.
    if (!changed) return;
    if (group.contains(focused) && document.activeElement !== focused) focused.focus({ preventScroll: true });
    const order = buttons().map(button => button.dataset.choice);
    platformFlow.reorder({ type: 'order-drop', surface, order: platformOrderAfterDrop(state.layout, order, surface, platformSlotMapping()) });
  };
  const cancel = event => { if (event.key === 'Escape') end(); };
  // Delegated: the card may add or make again the buttons while it stays drawn.
  group.addEventListener('dragstart', event => {
      const button = event.target.closest?.('button[data-choice]');
      if (!button) return;
      const p = selected();
      const surface = p?.manifest && platformOrderSurface(projectSurface(p));
      if (button.disabled || !isPlatformTabSurface(surface)) { event.preventDefault(); return; }
      dragSurface = surface;
      dragged = button;
      event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', button.dataset.choice);
      requestAnimationFrame(() => { if (dragged === button) button.classList.add('dragging'); });
      document.addEventListener('dragenter', enter, true); document.addEventListener('dragover', over, true);
      document.addEventListener('drop', drop, true); document.addEventListener('dragend', end, true);
      document.addEventListener('keydown', cancel, true); window.addEventListener('blur', end);
    });
  group.addEventListener('dragend', end);
}

/** Platform choices in the workspace's saved tab order (xrb-panel.json); new ones keep their place after them. */
export function orderedPlatforms(options, surface) {
  return orderedPlatformChoices(options, state.layout, surface, platformSlotMapping());
}

/** A dropdown of the Build and Publish forms as the model the React card draws. */
export function dropdownModel(label, name, value, opts) {
  const locked = !!(opts.disabled || opts.readonly);
  return {
    label, name, value: value ?? '', options: opts.options, labels: { ...opts.labels, ...opts.optionLabels }, raw: !!opts.raw,
    defaultLabel: opts.defaultLabel ?? '', marks: opts.marks, details: opts.optionDetails, disabled: !!opts.disabled, busyLabel: opts.busyLabel ?? null,
    error: locked ? null : state.fieldErrors[name] ?? null, busy: busyFields.has(name),
  };
}

/** A text field of the Build and Publish forms as the model the React card draws. */
export function textModel(label, name, value, opts = {}) {
  const locked = !!(opts.disabled || opts.readonly);
  return {
    label, name, value: value ?? '', className: opts.className, disabled: !!opts.disabled, readOnly: !!opts.readonly, title: opts.title || undefined,
    error: locked ? null : state.fieldErrors[name] ?? null, autoComplete: opts.autocomplete, busy: busyFields.has(name),
  };
}

export function platformModel(m, surface) {
  const { options: choices, labels, selected, warning } = platformChoices(m, pluginsView(), surface);
  // An unavailable chosen platform stays in place as a disabled tab (its reason is the tooltip), never a separate message.
  const unavailable = warning && !choices.includes(selected) ? selected : null;
  const options = orderedPlatforms(unavailable ? [...choices, selected] : choices, surface);
  const tabLabel = (value) => String(labels[value] ?? value).replace(/ \(unavailable\)$/, '');
  return { selected, options: options.map((value) => ({ value, label: tabLabel(value) })), warning: warning || null };
}

/** The identity fields the platform's packager declares (version excepted: it sits next to Build package). */
export function identityModels(p, titleOnly = false) {
  const pk = p.packaging, m = p.manifest;
  if (!pk?.available) return [];
  const id = m.plugins?.[pk.platform] ?? {};
  return pk.fields.filter((f) => f.kind !== 'version' && (f.key === 'title') === titleOnly && !f.hidden).map((f) => {
    const fixed = !!(f.fixed && id.lastPackaged);
    const label = f.key === 'title' ? 'Package title' : f.label;
    // The saved package title, as packaging uses it; the app name until one is set.
    return textModel(label, `plugins.${pk.platform}.${f.key}`, f.key === 'title' ? (id.title || m.name) : (id[f.key] ?? ''), {
      readonly: fixed, title: fixed ? `${label} is fixed after the first package` : (f.hint ?? ''),
    });
  });
}
