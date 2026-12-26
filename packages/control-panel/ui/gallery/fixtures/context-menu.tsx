// The right-click menus as their own scripts draw them, opened by the right-click they answer: a version field's bump
// menu (version-menu.js), a preset row's actions (preset-menu.js) and the Hands view's display menu
// (fullscreen-screens.js). The displays are a sample answer to the browser's Window Management API.
import './memory-storage.ts';
import { installIcons, iconSvg, openFloating } from '/design-system/design-system.js';
import { Field } from '/design-system/components/index.ts';
import { createVersionMenu } from '/features/shell/version-menu.js';
import { mountPresetMenu } from '/features/shell/preset-menu.js';
import { installFullscreenScreenMenu } from '/features/hands/fullscreen-screens.js';
import { drawInto } from '/shared/draw.tsx';

const stage = document.querySelector<HTMLElement>('#menu-case')!;
const until = async (ready: () => boolean) => { for (let i = 0; i < 100 && !ready(); i++) await new Promise(r => setTimeout(r, 20)); };
const rightClick = (target: Element) => {
  const box = target.getBoundingClientRect();
  target.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2, clientX: box.left + 16, clientY: box.bottom + 4 }));
};

/** The workflow card's version field and the Apps page's version menu, which index.html declares like this. */
async function version() {
  const field = Object.assign(document.createElement('div'), { className: 'version-field' });
  stage.append(field);
  drawInto(field, <Field label="Version"><input name="version" defaultValue="1.2.3" /></Field>);
  const menu = Object.assign(document.createElement('div'), { id: 'version-menu', className: 'menu ds-menu', hidden: true });
  menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Version actions');
  document.body.append(menu);
  const wire = createVersionMenu(menu, { closeMenu: () => { menu.hidden = true; }, placeMenu: (m: HTMLElement, x: number, y: number) => openFloating(m, { x, y }), selectedId: () => null });
  const input = field.querySelector('input')!;
  wire(input);
  rightClick(input);
  await until(() => !menu.hidden);
}

/** A Run presets button with three presets, its list open and the Studio row right-clicked; `locked` makes every preset read only and `confirm` has Delete pressed once. */
async function preset({ locked = false, confirm = false } = {}) {
  // The library sizes its frames while it lays out the page, and the preset menu closes when its window resizes.
  window.addEventListener('resize', event => event.stopImmediatePropagation());
  const slot = document.createElement('span');
  stage.append(slot);
  const view = { presets: [{ id: 'default', name: 'Default' }, { id: 'studio', name: 'Studio' }, { id: 'lab', name: 'Lab' }], selected: 'studio' };
  mountPresetMenu(slot, { protectedId: 'default', label: 'Run presets', readOnlyIds: new Set(locked ? view.presets.map(p => p.id) : []), confirmDelete: confirm, load: async () => view, mutate: async () => view, reset: async () => {} });
  slot.querySelector<HTMLButtonElement>('[data-presets-button]')!.click();
  await until(() => !!slot.querySelector('.ds-preset-menu [data-preset-id="studio"]'));
  rightClick(slot.querySelector('.ds-preset-menu [data-preset-id="studio"]')!);
  await until(() => !slot.querySelector<HTMLElement>('.ds-preset-context')!.hidden);
  if (confirm) {
    slot.querySelector<HTMLElement>('[data-preset-action="delete"]')!.click();
    await until(() => !!slot.querySelector('[data-preset-action="delete"][data-confirmed]'));
  }
}

/** The Run presets list as its button leaves it: `open`, `custom` (values match no preset), `loading` (the read never answers) or `error` (the read fails). */
async function presetList(kind: 'open' | 'custom' | 'loading' | 'error') {
  window.addEventListener('resize', event => event.stopImmediatePropagation());
  const slot = document.createElement('span');
  stage.append(slot);
  const view = { presets: [{ id: 'default', name: 'Default' }, { id: 'studio', name: 'Studio' }, { id: 'lab', name: 'Lab' }], selected: kind === 'custom' ? 'custom' : 'studio' };
  const load = kind === 'loading' ? () => new Promise<never>(() => {}) : kind === 'error' ? async () => { throw new Error('The sample read failed.'); } : async () => view;
  mountPresetMenu(slot, { protectedId: 'default', label: 'Run presets', load, mutate: async () => view, reset: async () => {} });
  slot.querySelector<HTMLButtonElement>('[data-presets-button]')!.click();
  await until(() => !!slot.querySelector('.ds-preset-menu:not([hidden]) [data-preset-id], .ds-preset-menu:not([hidden]) [role="status"]'));
}

/** The Hands view's fullscreen button with two displays; its menu offers to keep the panel and show only the 3D view. */
async function display({ supported = true } = {}) {
  const screens = [
    { label: '', isPrimary: true, left: 0, top: 0, width: 2560, height: 1440 },
    { label: '', isPrimary: false, left: 2560, top: 0, width: 1920, height: 1080 },
  ];
  Object.assign(window, { getScreenDetails: supported ? async () => ({ screens }) : undefined });
  const button = Object.assign(document.createElement('button'), { type: 'button', className: 'ds-icon-button', innerHTML: iconSvg('fullscreen') });
  button.setAttribute('aria-label', 'Fullscreen');
  stage.append(button);
  installFullscreenScreenMenu(button, { enter: () => {}, signal: new AbortController().signal, keepPanel: 'Only the 3D view' });
  rightClick(button);
  await until(() => !!document.querySelector(supported ? '.ds-fullscreen-screens:not([hidden]) [role="menuitemradio"]' : '.ds-fullscreen-screens:not([hidden])'));
}

const STATES: Record<string, () => Promise<void>> = {
  version, preset, display,
  'preset-locked': () => preset({ locked: true }), 'preset-delete': () => preset({ confirm: true }), 'display-unsupported': () => display({ supported: false }),
  'presets-open': () => presetList('open'), 'presets-custom': () => presetList('custom'), 'presets-loading': () => presetList('loading'), 'presets-error': () => presetList('error'),
};

try {
  const state = STATES[new URLSearchParams(location.search).get('state') ?? 'version'];
  if (!state) throw new Error('Unknown preview state.');
  installIcons(document);
  await state();
  document.documentElement.dataset.fixtureReady = 'true';
} catch (error) {
  const note = document.querySelector<HTMLElement>('#case-error')!; note.textContent = (error as Error).message; note.hidden = false;
}
