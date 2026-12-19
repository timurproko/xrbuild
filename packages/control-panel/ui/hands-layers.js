// The Layers tab: one Add layer picker for the skeleton layers (Smoothing, Constraints) and the hand mesh, a card per added layer.
// The Hands page and the Hands dialog on the Apps page both mount it, each with its own requests.
import { refreshDropdown } from './design-system.js';
import { mountHandsPostprocessing } from './hands-postprocessing.js';
import { drawLayersFrame } from './react/hands/layers.tsx';

export const shortLayerName = label => String(label ?? '').replace(/\s*hand\s+mesh$/i, '').trim() || String(label ?? '');
const CONSTRAINTS = 'core/constraints';
const keyOf = p => p ? `${p.owner}/${p.id}` : '';
/** A skeleton layer's place: the Constraints layer after the filters. A card edits the layer of its own place. */
const slotOf = key => key === CONSTRAINTS ? 'constraints' : 'smoothing';
const SLOT_DEFAULT = { smoothing: { owner: 'core', id: 'experimental-refiner' }, constraints: { owner: 'core', id: 'constraints' } };

/**
 * The saved stack (an ordered list of layers) seen as the one-module choice a card edits: the layer of this place, and the
 * modules that can take it. Delivery names the layers the run was told to apply, so a card is "applied" by its own entry.
 */
export function projectSlot(data, slot) {
  const layer = data.choice?.layers?.find(l => slotOf(keyOf(l.key)) === slot) ?? null;
  const delivery = data.delivery && { ...data.delivery, owner: null, id: null, ...(layer && data.delivery.layers?.includes(keyOf(layer.key)) ? { owner: layer.key.owner, id: layer.key.id } : {}) };
  return { ...data, plugins: data.plugins.filter(p => slotOf(keyOf(p)) === slot),
    choice: { version: 1, selected: layer?.key ?? null, ...(layer ? { enabled: layer.enabled } : {}), settings: layer?.settings ? { [keyOf(layer.key)]: layer.settings } : {} }, delivery };
}

/**
 * Mounts the three sections and the shared picker in `container` (the frame is drawn when the container does not hold it yet).
 * `correction` and `mesh` are the options of the skeleton cards' editors and of the mesh editor: load, save, retry, serialize, onLayer, onActivity.
 * Both skeleton cards (Smoothing, Constraints) share the one `correction` request set; `correction.onLayer(layer, layers)` hears the
 * last enabled skeleton layer and every layer by place. `onNeedsSetup(needs)` hears whether any shown layer has an unmet prerequisite.
 */
export function mountHandLayers(container, { correction: correctionOptions = {}, mesh: meshOptions = {}, onNeedsSetup = () => {} } = {}) {
  container.classList.add('hands-layers');
  const disposeFrame = container.querySelector('#hands-layer-picker') ? null : drawLayersFrame(container);
  const find = id => container.querySelector(`#${id}`);
  const smoothingRoot = find('hands-correction-root'), constraintsRoot = find('hands-constraints-root'), meshRoot = find('hands-postprocessing-root');
  const picker = find('hands-layer-picker'), pickerValue = find('hands-layer-value'), none = find('hands-post-empty'), empty = find('hands-layers-empty');
  // Both skeleton cards read the same saved stack: one request serves both, and a save makes the next read fresh.
  let inflight = new Map(), latest = null;
  const sharedLoad = presetId => {
    const k = presetId ?? '';
    if (!inflight.has(k)) inflight.set(k, correctionOptions.load(presetId).finally(() => inflight.delete(k)));
    return inflight.get(k);
  };
  const shown = { smoothing: null, constraints: null };
  const reportLayers = () => correctionOptions.onLayer?.(shown.constraints ?? shown.smoothing, { ...shown });
  const slotEditor = (slot, root, swatchId) => {
    const sent = result => { inflight = new Map(); latest = { ...latest, ...result }; return projectSlot(latest, slot); };
    const own = () => latest?.choice?.layers?.find(l => slotOf(keyOf(l.key)) === slot)?.key ?? SLOT_DEFAULT[slot];
    return mountHandsPostprocessing(root, { ...correctionOptions, correction: true, swatchId,
      load: async presetId => { latest = await sharedLoad(presetId); return projectSlot(latest, slot); },
      save: async body => sent(await correctionOptions.save({ ...body, layer: body.selected ?? own() })),
      retry: async body => sent(await correctionOptions.retry(body)),
      onLayer: layer => { if (JSON.stringify(layer) === JSON.stringify(shown[slot])) return; shown[slot] = layer; reportLayers(); } });
  };
  const smoothing = slotEditor('smoothing', smoothingRoot, 'hands-correction-color');
  const constraints = slotEditor('constraints', constraintsRoot, 'hands-constraints-color');
  // A refresh with the page's own read of the stack goes to a card as the choice it edits.
  const viewOf = (editor, slot) => new Proxy(editor, { get: (target, name) => name === 'refresh' ? (data, options) => { latest = data; return target.refresh(projectSlot(data, slot), options); } : target[name] });
  const mesh = mountHandsPostprocessing(meshRoot, meshOptions);
  // With no layer plugin at all the tab shows a short note instead of an empty picker.
  const showNone = () => { none.hidden = !meshRoot.hidden || !smoothingRoot.hidden || !constraintsRoot.hidden; };
  // Each section still owns its layers: a pick goes to that section's own (hidden) picker, which adds the layer as before.
  // A skeleton layer is added beside the others, so once added it is greyed in the picker (its card removes it); a hand mesh layer replaces the running one.
  const sections = [
    { root: smoothingRoot, title: 'Skeleton', layers: '[data-correction-layers]', value: '[data-correction-layer-value]', name: label => label, skeleton: true },
    { root: constraintsRoot, title: 'Skeleton', layers: '[data-correction-layers]', value: '[data-correction-layer-value]', name: label => label, skeleton: true },
    { root: meshRoot, title: 'Hand mesh', layers: '[data-mesh-layers]', value: '[data-mesh-layer-value]', name: shortLayerName },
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
        options.push(key); labels[key] = section.name(names[key] ?? key); groups[key] = section.title;
        if (value?.value === key) { checked.push(key); if (section.skeleton) added.push(key); }
      }
    }
    picker.dataset.options = options.join('|'); picker.dataset.labels = JSON.stringify(labels);
    picker.dataset.groups = JSON.stringify(groups); picker.dataset.checked = checked.join('|'); picker.dataset.disabled = added.join('|');
    picker.hidden = !options.length; pickerValue.value = ''; refreshDropdown(picker);
    const cards = sections.some(section => !section.root.hidden && section.root.querySelector('[data-mesh-layer], [data-correction-layer]')?.hidden === false);
    empty.hidden = picker.hidden || cards;
    showNone();
    const needs = needsSetup();
    if (needs !== reported) { reported = needs; onNeedsSetup(needs); }
  };
  // Re-read before the list opens, and whenever a section re-renders its choices.
  picker.addEventListener('pointerdown', sync, { capture: true }); picker.addEventListener('keydown', sync, { capture: true });
  const observer = new MutationObserver(sync);
  for (const section of sections) observer.observe(section.root, { attributes: true, subtree: true, attributeFilter: ['hidden', 'data-options', 'data-labels', 'data-prerequisite'] });
  const pick = () => {
    const key = pickerValue.value; if (!key) return;
    for (const section of sections) {
      const layers = section.root.querySelector(section.layers), value = section.root.querySelector(section.value);
      if (!value || !layers?.dataset.options.split('|').includes(key)) continue;
      value.value = key; value.dispatchEvent(new Event('change', { bubbles: true })); break;
    }
    sync();
  };
  pickerValue.addEventListener('change', pick);
  sync();
  return {
    correction: viewOf(smoothing, 'smoothing'), constraints: viewOf(constraints, 'constraints'), mesh,
    correctionRoot: smoothingRoot, constraintsRoot, meshRoot, needsSetup,
    dispose() { observer.disconnect(); pickerValue.removeEventListener('change', pick); smoothing.dispose?.(); constraints.dispose?.(); mesh.dispose?.(); disposeFrame?.(); },
  };
}
