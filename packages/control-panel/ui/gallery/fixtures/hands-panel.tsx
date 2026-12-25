// The Hands page's side panel with sample values, its tab layout and its presets button: one tab per state. Only the
// panel is shown; the 3D view and the header the page draws around it are not part of this block. Nothing is saved or started.
import './memory-storage.ts';
import { installDropdowns, installIcons, installNumberSteppers, installRanges, installTabs, installTooltips } from '/design-system/design-system.js';
import { drawAdjustmentsForm } from '/features/hands/adjustments.tsx';
import { mountHandsPresets } from '/features/hands/hands-presets.js';
import { mountTabOverflow } from '/features/hands/hands-layout.js';
import { publishLayerPicker } from '/features/hands/layers.tsx';
import { HandsPage } from '/features/hands/page.tsx';
import { createRootMount } from '/shared/mount.tsx';
import { ADJUST_FIELDS, HANDS_PAGE_PREFIX, createAdjustmentsStore, type AdjustFieldView } from '/state/hands-adjustments-store.ts';
import { updateHandsPage } from '/state/hands-page-store.ts';

const tab = new URLSearchParams(location.search).get('state') ?? 'setup';
const SAMPLE: Record<string, string> = { 'appearance.jointColorLinear': '#3366ff', 'appearance.boneColorLinear': '#9aa7c7', 'appearance.indicatorColorLinear': '#ffb020' };

try {
  const store = createAdjustmentsStore(HANDS_PAGE_PREFIX);
  createRootMount().show(document.querySelector<HTMLElement>('#hands-app')!, <HandsPage />);
  installIcons(document); installDropdowns(document); installNumberSteppers(document); installRanges(document); installTooltips(document); installTabs(document);
  updateHandsPage({
    tab,
    provider: { choices: [{ value: 'synthetic', label: 'Synthetic hands' }, { value: 'camera', label: 'Camera' }], value: 'synthetic', disabled: false, title: '' },
    animation: { visible: true, value: 'wave', disabled: false, choices: [{ value: 'still', label: 'Still' }, { value: 'wave', label: 'Wave' }] },
  });
  publishLayerPicker({ options: ['smoothing', 'mesh'], labels: { smoothing: 'Smoothing', mesh: 'Hand mesh' }, groups: { smoothing: 'Skeleton', mesh: 'Hand mesh' }, checked: [], disabled: [], none: false, empty: true, choose() {}, beforeOpen() {} });
  const fields = Object.fromEntries(ADJUST_FIELDS.map(spec => {
    const value = spec.kind === 'color' ? SAMPLE[spec.key] ?? '#ffffff' : spec.kind === 'checkbox' ? '' : String(spec.min !== undefined && spec.min < 0 ? 0 : spec.max !== undefined && spec.max <= 2 ? spec.max / 2 : (spec.min ?? 0) + 4);
    const field: AdjustFieldView = { text: value, slider: spec.kind === 'number' ? Number(value) : '', checked: spec.kind === 'checkbox', error: '' };
    return [spec.key, field];
  }));
  store.update({ ready: true, fields });
  drawAdjustmentsForm(document.querySelector<HTMLElement>('#hands-adjustments-root')!, HANDS_PAGE_PREFIX, true, store.store);
  // What pages/hands.js adds to the tab strip: the layout that turns the tabs into icons when they do not fit, and the
  // presets slot at its end, with no presets saved yet.
  const bar = document.querySelector<HTMLElement>('.hands-adjustment-tabs')!;
  mountTabOverflow(bar);
  const presets = { revision: 'sample', presets: [{ id: 'default', name: 'Default' }], selected: 'default' };
  mountHandsPresets(bar, { api: async () => presets, canImport: async () => false, onSelected: () => {}, reset: async () => {} });
  document.querySelector('[data-page-pending]')?.removeAttribute('data-page-pending');
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
