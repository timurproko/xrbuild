// The Layers tab: one Add layer picker for the skeleton layers (Smoothing, Constraints) and the hand mesh, a card per added layer, under a
// heading for each layer type. Skeleton cards are listed in run order, and dragging one (or its grip's arrow keys) changes that order.
// Every card collapses, and stays as it was left. The Hands page and the Hands dialog on the Apps page both mount it, each with its own requests.
import { refreshDropdown } from './design-system.js';
import { mountHandsPostprocessing } from './hands-postprocessing.js';
import { drawLayersFrame } from './react/hands/layers.tsx';
import { projectSlot, keyOf, slotOf, SLOT_DEFAULT, LAYER_COLORS, layerColorKey } from './hands-layer-slots.js';
import { isPanelUnavailable } from './navigation.js';
import { toast } from './toast.js';
export { projectSlot, LAYER_COLORS, layerColorKey };

export const shortLayerName = label => String(label ?? '').replace(/\s*hand\s+mesh$/i, '').trim() || String(label ?? '');
/** The layer keys of collapsed cards, shared by the Hands page and every app's Hands dialog. */
export const COLLAPSED_STORAGE_KEY = 'xrb.handsLayersCollapsed';
function readCollapsed(storage) {
  try { const keys = JSON.parse(storage.getItem(COLLAPSED_STORAGE_KEY) ?? '[]'); return new Set(Array.isArray(keys) ? keys.filter(key => typeof key === 'string') : []); }
  catch { return null; }
}
/**
 * Mounts the three sections and the shared picker in `container` (the frame is drawn when the container does not hold it yet).
 * `correction` and `mesh` are the options of the skeleton cards' editors and of the mesh editor: load, save, retry, serialize, onLayer, onActivity.
 * Both skeleton cards (Smoothing, Constraints) share the one `correction` request set; `correction.onLayer(layer, layers)` hears the
 * last enabled skeleton layer in run order, every layer by place, and `layers.last`, the place of that last layer.
 * `onNeedsSetup(needs)` hears whether any shown layer has an unmet prerequisite.
 * `jointAxes` adds the Joint axes checkbox to the Constraints card's Show row, for a page with a Hands preview to run.
 */
export function mountHandLayers(container, { correction: correctionOptions = {}, mesh: meshOptions = {}, onNeedsSetup = () => {}, jointAxes = false } = {}) {
  container.classList.add('hands-layers');
  const disposeFrame = container.querySelector('#hands-layer-picker') ? null : drawLayersFrame(container);
  const doc = container.ownerDocument, storage = doc.defaultView?.localStorage;
  const find = id => container.querySelector(`#${id}`);
  const smoothingRoot = find('hands-correction-root'), constraintsRoot = find('hands-constraints-root'), meshRoot = find('hands-postprocessing-root');
  const skeletonGroup = container.querySelector('[data-layer-group="skeleton"]');
  const picker = find('hands-layer-picker'), pickerValue = find('hands-layer-value'), none = find('hands-post-empty'), empty = find('hands-layers-empty');
  const serialize = correctionOptions.serialize ?? (operation => operation());
  // A preset being chosen or a panel restart takes no edit (panel-away.js).
  const paused = () => !!doc.xrbPanelRestarting || !!doc.xrbHandsSwitching;
  // Each skeleton card reads the stack for itself: a card's commit must never reuse a read that began before another card's write.
  let latest = null, sections = [], moving = false, orderKey = null;
  const shown = { smoothing: null, constraints: null };
  /** The skeleton places in run order: the saved stack's order, then the place it does not hold. */
  const runOrder = () => [...new Set([...(latest?.choice?.layers ?? []).map(l => slotOf(keyOf(l.key))), 'smoothing', 'constraints'])];
  const rootOf = slot => slot === 'constraints' ? constraintsRoot : smoothingRoot;
  const reportLayers = () => {
    const last = runOrder().filter(slot => shown[slot]).at(-1) ?? null;
    correctionOptions.onLayer?.(last ? shown[last] : null, { ...shown, last });
  };
  // Moving a node drops the focus inside it, so it is given back.
  const placeRoots = roots => {
    const focused = doc.activeElement, current = [...skeletonGroup.children].filter(el => roots.includes(el));
    if (roots.every((root, i) => current[i] === root)) return;
    skeletonGroup.append(...roots);
    if (focused && roots.some(root => root.contains(focused))) focused.focus({ preventScroll: true });
  };
  // The cards follow the saved order, except while a reorder of the user's is being saved: they already show it.
  const applyOrder = () => {
    if (moving) return;
    const slots = runOrder(); placeRoots(slots.map(rootOf));
    if (slots.join('|') !== orderKey) { orderKey = slots.join('|'); reportLayers(); }
  };
  const take = data => { latest = data; applyOrder(); };
  // Every card re-reads the stack each second, so a read can begin before a save and answer after it with the stack the save
  // replaced: taken, it moves a dragged card back, Display rows too, until the next read. A save's answer or the page's
  // refresh therefore fences off every read begun before it.
  let fence = 0;
  const settle = data => { fence++; take(data); };
  const readStack = async presetId => {
    const begun = fence, data = await correctionOptions.load(presetId);
    if (begun === fence) take(data);
    return data;
  };
  let collapsed = (storage && readCollapsed(storage)) ?? new Set();
  /** Each card's chevron, body and grip. Writes only what changed: the sections' observer hears `hidden`. */
  const cards = () => {
    const skeletons = sections.filter(section => section.skeleton && !section.root.hidden && !section.card.hidden).length;
    for (const section of sections) {
      const { card, body, collapse, grip } = section, key = section.root.querySelector(section.value)?.value ?? '';
      const name = section.title.textContent || 'layer', folded = !!key && collapsed.has(key);
      if (card.hasAttribute('data-collapsed') !== folded) card.toggleAttribute('data-collapsed', folded);
      if (body.hidden !== folded) body.hidden = folded;
      collapse.setAttribute('aria-expanded', String(!folded)); collapse.setAttribute('aria-label', `${folded ? 'Expand' : 'Collapse'} ${name}`);
      collapse.dataset.tooltip = folded ? 'Expand' : 'Collapse';
      if (!grip) continue;
      if (grip.hidden !== skeletons < 2) grip.hidden = skeletons < 2;
      grip.setAttribute('aria-label', `Reorder ${name}`);
    }
  };
  const slotEditor = (slot, root, swatchId, extra = {}) => {
    const sent = result => { settle({ ...latest, ...result }); return projectSlot(latest, slot); };
    const own = () => latest?.choice?.layers?.find(l => slotOf(keyOf(l.key)) === slot)?.key ?? SLOT_DEFAULT[slot];
    return mountHandsPostprocessing(root, { ...correctionOptions, ...extra, correction: true, swatchId,
      load: async presetId => projectSlot(await readStack(presetId), slot),
      save: async body => sent(await correctionOptions.save({ ...body, layer: body.selected ?? own() })),
      retry: async body => sent(await correctionOptions.retry(body)),
      onLayer: layer => { cards(); if (JSON.stringify(layer) === JSON.stringify(shown[slot])) return; shown[slot] = layer; reportLayers(); } });
  };
  const smoothing = slotEditor('smoothing', smoothingRoot, 'hands-correction-color');
  const constraints = slotEditor('constraints', constraintsRoot, 'hands-constraints-color', { jointAxes });
  // A refresh with the page's own read of the stack goes to a card as the choice it edits.
  const viewOf = (editor, slot) => new Proxy(editor, { get: (target, name) => name === 'refresh' ? (data, options) => { settle(data); return target.refresh(projectSlot(data, slot), options); } : target[name] });
  const mesh = mountHandsPostprocessing(meshRoot, { ...meshOptions, title: shortLayerName, onLayer: layer => { cards(); meshOptions.onLayer?.(layer); } });
  // With no layer plugin at all the tab shows a short note instead of an empty picker.
  const showNone = () => { none.hidden = !meshRoot.hidden || !smoothingRoot.hidden || !constraintsRoot.hidden; };
  // Each section still owns its layers: a pick goes to that section's own (hidden) picker, which adds the layer as before.
  // A skeleton layer is added beside the others, so once added it is greyed in the picker (its card removes it); a hand mesh layer replaces the running one.
  const section = (root, kind, extra) => ({ root, layers: `[data-${kind}-layers]`, value: `[data-${kind}-layer-value]`, card: root.querySelector(`[data-${kind}-layer]`),
    title: root.querySelector(`[data-${kind}-layer-title]`), body: root.querySelector('[data-layer-body]'), collapse: root.querySelector('[data-layer-collapse]'), grip: null, ...extra });
  sections = [
    section(smoothingRoot, 'correction', { group: 'Skeleton', name: label => label, skeleton: true, slot: 'smoothing', grip: smoothingRoot.querySelector('[data-layer-grip]') }),
    section(constraintsRoot, 'correction', { group: 'Skeleton', name: label => label, skeleton: true, slot: 'constraints', grip: constraintsRoot.querySelector('[data-layer-grip]') }),
    section(meshRoot, 'mesh', { group: 'Hand mesh', name: shortLayerName }),
  ];
  // Exactly when a Prerequisite chip shows in a section that shows.
  const needsSetup = () => sections.some(section => !section.root.hidden && [...section.root.querySelectorAll('[data-prerequisite="true"]')].some(chip => !chip.hidden));
  let reported = null;
  const sync = () => {
    const options = [], labels = {}, groups = {}, checked = [], added = [];
    for (const section of sections) {
      const layers = section.root.querySelector(section.layers), value = section.root.querySelector(section.value);
      if (section.root.hidden || !layers?.dataset.options) continue;
      const names = JSON.parse(layers.dataset.labels || '{}');
      for (const key of layers.dataset.options.split('|').filter(Boolean)) {
        options.push(key); labels[key] = section.name(names[key] ?? key); groups[key] = section.group;
        if (value?.value === key) { checked.push(key); if (section.skeleton) added.push(key); }
      }
    }
    picker.dataset.options = options.join('|'); picker.dataset.labels = JSON.stringify(labels);
    picker.dataset.groups = JSON.stringify(groups); picker.dataset.checked = checked.join('|'); picker.dataset.disabled = added.join('|');
    picker.hidden = !options.length; pickerValue.value = ''; refreshDropdown(picker);
    const shownCards = sections.some(section => !section.root.hidden && section.card.hidden === false);
    empty.hidden = picker.hidden || shownCards;
    showNone(); cards();
    const needs = needsSetup();
    if (needs !== reported) { reported = needs; onNeedsSetup(needs); }
  };
  // Re-read before the list opens, and whenever a section re-renders its choices.
  picker.addEventListener('pointerdown', sync, { capture: true }); picker.addEventListener('keydown', sync, { capture: true });
  const observer = new MutationObserver(sync);
  for (const section of sections) observer.observe(section.root, { attributes: true, subtree: true, attributeFilter: ['hidden', 'data-options', 'data-labels', 'data-prerequisite'] });
  const pick = () => {
    const key = pickerValue.value; if (!key) return;
    if (paused()) { pickerValue.value = ''; return; }
    for (const section of sections) {
      const layers = section.root.querySelector(section.layers), value = section.root.querySelector(section.value);
      if (!value || !layers?.dataset.options.split('|').includes(key)) continue;
      value.value = key; value.dispatchEvent(new Event('change', { bubbles: true })); break;
    }
    sync();
  };
  pickerValue.addEventListener('change', pick);
  const sectionOf = element => sections.find(section => section.root.contains(element));
  /** The skeleton cards shown, in the order they stand. */
  const skeletonCards = () => [...skeletonGroup.children].map(sectionOf).filter(section => section?.skeleton && !section.root.hidden && !section.card.hidden);
  // A collapsed card is remembered by its layer, so a layer keeps its state across presets, reloads and the Apps page's dialog.
  const toggle = event => {
    const button = event.target.closest?.('[data-layer-collapse]'), section = button && sectionOf(button);
    const key = section?.root.querySelector(section.value)?.value; if (!key) return;
    collapsed = (storage && readCollapsed(storage)) ?? collapsed;
    if (!collapsed.delete(key)) collapsed.add(key);
    try { storage?.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify([...collapsed])); } catch { /* storage unavailable: this page only */ }
    cards();
  };
  /** Saves the skeleton cards in the order given; the cards move at once and go back if the save is refused. */
  const move = ordered => {
    const keys = ordered.map(section => section.root.querySelector(section.value)?.value ?? ''), saved = (latest?.choice?.layers ?? []).map(l => keyOf(l.key));
    // A layer still being added or removed is not in the saved stack yet: the order waits for it.
    if (moving || paused() || keys.join('|') === saved.join('|') || keys.length !== saved.length || keys.some(key => !saved.includes(key))) return;
    placeRoots(ordered.map(section => section.root));
    moving = true;
    const presetId = latest?.presetId;
    return Promise.resolve(serialize(async () => {
      const current = await correctionOptions.load(presetId);
      if (presetId !== current.presetId) throw new Error('Hand preset was deleted or changed; reload before reordering');
      const result = await correctionOptions.save({ presetId, order: keys, revision: current.revision, registryRevision: current.registryRevision });
      settle({ ...current, ...result });
      smoothing.refresh(projectSlot(latest, 'smoothing')); constraints.refresh(projectSlot(latest, 'constraints'));
    })).catch(error => { if (!isPanelUnavailable(error)) toast({ title: 'Layers', message: `Couldn't reorder the layers. ${error.message}`, tone: 'err' }, doc); })
      .finally(() => { moving = false; applyOrder(); });
  };
  let drag = null;
  const endDrag = () => {
    if (!drag) return;
    for (const section of sections) { delete section.card.dataset.dragging; delete section.card.dataset.drop; }
    delete container.dataset.layerDragging; drag = null;
  };
  const dragStart = event => {
    const grip = event.target.closest?.('[data-layer-grip]'), section = grip && sectionOf(grip);
    if (!section?.skeleton || grip.hidden || event.button !== 0 || drag || moving || paused()) return;
    event.preventDefault(); grip.setPointerCapture?.(event.pointerId);
    drag = { section, pointerId: event.pointerId, target: null, place: null };
    section.card.dataset.dragging = ''; container.dataset.layerDragging = '';
  };
  // The card under the pointer, or the first or last one past the ends, takes the drop before or after it.
  const dragMove = event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const others = skeletonCards().filter(section => section !== drag.section);
    let target = null, place = null;
    for (const section of others) {
      const box = section.card.getBoundingClientRect();
      if (event.clientY >= box.top && event.clientY <= box.bottom) { target = section; place = event.clientY < box.top + box.height / 2 ? 'before' : 'after'; }
    }
    if (!target && others.length) {
      if (event.clientY < others[0].card.getBoundingClientRect().top) [target, place] = [others[0], 'before'];
      else if (event.clientY > others.at(-1).card.getBoundingClientRect().bottom) [target, place] = [others.at(-1), 'after'];
    }
    for (const section of others) { if (section === target) section.card.dataset.drop = place; else delete section.card.dataset.drop; }
    drag.target = target; drag.place = place;
  };
  const dragEnd = event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { section, target, place } = drag; endDrag();
    if (!target) return;
    const ordered = skeletonCards().filter(other => other !== section);
    ordered.splice(ordered.indexOf(target) + (place === 'after' ? 1 : 0), 0, section);
    void move(ordered);
  };
  const keyMove = event => {
    const grip = event.target.closest?.('[data-layer-grip]'), section = grip && sectionOf(grip);
    if (!section?.skeleton || !['ArrowUp', 'ArrowDown'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const ordered = skeletonCards(), at = ordered.indexOf(section), to = at + (event.key === 'ArrowUp' ? -1 : 1);
    if (at < 0 || to < 0 || to >= ordered.length) return;
    ordered.splice(at, 1); ordered.splice(to, 0, section); void move(ordered);
  };
  const listeners = [['click', toggle], ['pointerdown', dragStart], ['pointermove', dragMove], ['pointerup', dragEnd], ['pointercancel', endDrag], ['lostpointercapture', endDrag], ['keydown', keyMove]];
  for (const [type, listener] of listeners) container.addEventListener(type, listener);
  sync(); applyOrder();
  return {
    correction: viewOf(smoothing, 'smoothing'), constraints: viewOf(constraints, 'constraints'), mesh,
    correctionRoot: smoothingRoot, constraintsRoot, meshRoot, needsSetup,
    dispose() {
      observer.disconnect(); pickerValue.removeEventListener('change', pick);
      for (const [type, listener] of listeners) container.removeEventListener(type, listener);
      smoothing.dispose?.(); constraints.dispose?.(); mesh.dispose?.(); disposeFrame?.();
    },
  };
}
