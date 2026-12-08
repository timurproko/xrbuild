// The Layers tab: one Add layer picker for filters (corrective skeletons) and hand meshes, a card per added layer.
// The Hands page and the Hands dialog on the Apps page both mount it, each with its own requests.
import { refreshDropdown } from './design-system.js';
import { mountHandsPostprocessing } from './hands-postprocessing.js';

export const shortLayerName = label => String(label ?? '').replace(/\s*hand\s+mesh$/i, '').trim() || String(label ?? '');
const MARKUP = `<div id="hands-post-empty" class="empty-note">No plugins installed.</div>
<div class="dropdown" id="hands-layer-picker" data-placeholder="Add layer" data-default="Add layer" data-options="" data-labels="{}" data-groups="{}" data-checked="" hidden><input type="hidden" id="hands-layer-value" value=""><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Add layer">Add layer</button></div>
<div id="hands-layers-empty" class="empty-note hands-layers-empty" hidden>No layers yet.</div>
<div id="hands-correction-root" hidden></div>
<div id="hands-postprocessing-root" hidden></div>`;

/**
 * Mounts both layer sections and the shared picker in `container` (its markup is created when the page did not ship it).
 * `correction` and `mesh` are the options of each section's editor: load, save, retry, serialize, onLayer, onActivity.
 * `onNeedsSetup(needs)` hears whether any shown layer has an unmet prerequisite (its Prerequisite chip shows).
 */
export function mountHandLayers(container, { correction: correctionOptions = {}, mesh: meshOptions = {}, onNeedsSetup = () => {} } = {}) {
  container.classList.add('hands-layers');
  if (!container.querySelector('#hands-layer-picker')) container.innerHTML = MARKUP;
  const find = id => container.querySelector(`#${id}`);
  const correctionRoot = find('hands-correction-root'), meshRoot = find('hands-postprocessing-root');
  const picker = find('hands-layer-picker'), pickerValue = find('hands-layer-value'), none = find('hands-post-empty'), empty = find('hands-layers-empty');
  const correction = mountHandsPostprocessing(correctionRoot, { ...correctionOptions, correction: true });
  const mesh = mountHandsPostprocessing(meshRoot, meshOptions);
  // With no layer plugin at all the tab shows a short note instead of an empty picker.
  const showNone = () => { none.hidden = !meshRoot.hidden || !correctionRoot.hidden; };
  // Each section still owns its layers: a pick goes to that section's own (hidden) picker, which adds the layer as before.
  const sections = [
    { root: correctionRoot, title: 'Filters', layers: '[data-correction-layers]', value: '[data-correction-layer-value]', name: label => label },
    { root: meshRoot, title: 'Hand mesh', layers: '[data-mesh-layers]', value: '[data-mesh-layer-value]', name: shortLayerName },
  ];
  // Exactly when a Prerequisite chip shows in a section that shows.
  const needsSetup = () => sections.some(section => !section.root.hidden && [...section.root.querySelectorAll('[data-prerequisite="true"]')].some(chip => !chip.hidden));
  let reported = null;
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
    empty.hidden = picker.hidden || added;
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
    correction, mesh, correctionRoot, meshRoot, needsSetup,
    dispose() { observer.disconnect(); pickerValue.removeEventListener('change', pick); correction.dispose?.(); mesh.dispose?.(); },
  };
}
