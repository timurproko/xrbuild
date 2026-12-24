// xrb-controller-map: both controllers drawn with a colour-coded callout per input slot, each holding a menu of the
// choices that fit that slot. The slots and the slot logic are the runtime's CONTROLLER_SLOTS, slotValue and setSlotValue,
// served from the runtime (/sdk/controller-schemas.js), so nothing here repeats the list of inputs or actions.
import { controllerAnchors, controllerArtSvg, SLOT_GROUP } from '/shared/controller-art.js';
import { closeDropdown, drawDropdown, openDropdown, renderField } from '/design-system/design-system.js';
import { CONTROLLER_SLOTS, setSlotValue, slotValue } from '/sdk/controller-schemas.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const HANDS = ['left', 'right'];
export { setSlotValue, slotValue };

function calloutMenu(slot, value, actions, readOnly, appId) {
  if (slot.kind === 'reserved') return `<div class="dropdown xrb-controller-menu" data-options="reserved" data-raw="1" data-labels="${esc(JSON.stringify({ reserved: 'Reserved by the system' }))}"><input type="hidden" value="reserved"><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Right system button" disabled></button></div>`;
  const own = actions.filter((a) => a.kind === slot.kind);
  const core = slot.choices.filter((c) => c.id !== 'none');
  const values = [...core.map((c) => c.id), ...own.map((a) => a.id)];
  const labels = Object.fromEntries([...slot.choices.map((c) => [c.id, c.label]), ...own.map((a) => [a.id, a.label])]);
  const groups = Object.fromEntries(own.map((a) => [a.id, 'App actions']));
  const marks = {}, details = {};
  if (value === 'mixed') { values.unshift('mixed'); labels.mixed = 'Mixed'; details.mixed = 'Set by hand in the file'; marks.mixed = 'warn'; }
  else if (value !== 'none' && !values.includes(value)) {
    const declared = actions.find((a) => a.id === value);
    values.push(value); labels[value] = declared?.label ?? value; groups[value] = 'App actions'; marks[value] = 'warn';
    details[value] = declared ? (declared.kind === 'axis' ? 'Axis action' : 'Button action') : 'Not declared by this app';
  }
  values.unshift('none');
  const name = `${slot.hand}.${slot.id}`, aria = `${slot.hand === 'left' ? 'Left' : 'Right'} ${slot.label.replace(/^(.)/, (c) => c.toLowerCase()).replace(/^([a-z]) button$/, (_m, l) => `${l.toUpperCase()} button`)}`;
  // Reattach the dropdown after a form redraw without giving the binding a name that submits with the manifest.
  const identity = appId == null ? '' : ` id="${esc(`controller-binding:${encodeURIComponent(appId)}:${name}`)}"`;
  return `<div class="dropdown xrb-controller-menu" data-options="${esc(values.join('|'))}" data-raw="1" data-labels="${esc(JSON.stringify(labels))}"${own.length || groups[value] ? ` data-groups="${esc(JSON.stringify(groups))}"` : ''}${Object.keys(marks).length ? ` data-marks="${esc(JSON.stringify(marks))}" data-details="${esc(JSON.stringify(details))}"` : ''}>
    <input type="hidden"${identity} data-slot-input="${esc(name)}" value="${esc(value)}"><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(aria)}"${readOnly ? ' disabled' : ''}></button></div>`;
}

function callout(slot, bindings, actions, readOnly, appId) {
  const group = SLOT_GROUP[slot.id];
  const body = calloutMenu(slot, slot.kind === 'reserved' ? 'reserved' : slotValue(bindings, slot), actions, readOnly, appId);
  return `<div class="xrb-controller-callout" data-slot="${slot.hand}.${slot.id}" data-group="${group}"${slot.kind === 'reserved' ? ' data-reserved' : ''}>
    ${renderField(`<span class="xrb-controller-label"><span class="xrb-controller-dot" aria-hidden="true"></span>${esc(slot.label)}</span>`, body, { tag: 'div' })}</div>`;
}

/** Keep each input colour together, then follow drawing height within the group. */
function orderedSlots(hand, slots) {
  const anchors = controllerAnchors(hand), groups = ['stick', 'face', 'system', 'trigger', 'grip'];
  return slots.filter((s) => s.hand === hand).map((s, i) => [s, groups.indexOf(SLOT_GROUP[s.id]), anchors[s.id]?.y ?? Infinity, i])
    .sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map(([s]) => s);
}

/**
 * The markup of the map: `slots` from the API, `bindings` of the schema, the app's own `actions`; `readOnly` shows the
 * values with disabled menus (a built-in schema).
 */
export function controllerMapHtml({ slots = CONTROLLER_SLOTS, bindings, actions = [], readOnly = false, hand = null, showHeading = true, fieldGrid = false, appId = null }) {
  const half = (hand) => `<section class="xrb-controller-half${fieldGrid ? ' settings-grid' : ''}" data-hand="${hand}" aria-label="${hand === 'left' ? 'Left' : 'Right'} controller">
    ${showHeading ? `<h3 class="xrb-section-label">${hand === 'left' ? 'Left' : 'Right'} controller</h3>` : ''}
    <div class="xrb-controller-callouts">${orderedSlots(hand, slots).map((s) => callout(s, bindings, actions, readOnly, appId)).join('')}</div>
    <div class="xrb-controller-figure">${controllerArtSvg(hand)}</div></section>`;
  return `<div class="xrb-controller-map${readOnly ? ' is-read-only' : ''}">${(hand ? [hand] : HANDS).map(half).join('')}</div>`;
}

/** Widths below which the halves stack, and below which the leader lines give way to the colour dots alone. */
export const STACK_BELOW = 720, LINES_BELOW = 480;

/**
 * Wires a rendered map: hover or focus on a callout highlights its input, a click on an input opens its menu, the
 * leader lines follow the layout. `onChange(slot, value)` hears a menu choice. Returns a disposer.
 */
export function mountControllerMap(root, { slots = CONTROLLER_SLOTS, onChange } = {}) {
  const map = root.matches?.('.xrb-controller-map') ? root : root.querySelector('.xrb-controller-map');
  if (!map) return () => {};
  const slotOf = (key) => slots?.find((s) => `${s.hand}.${s.id}` === key);
  let hoverKey = null, focusKey = null, pressed = null;
  const ownerOf = key => map.querySelector(`.xrb-controller-callout[data-slot="${key}"] .dropdown`);
  const highlight = () => {
    const opened = map.querySelector('.dropdown-btn[aria-expanded="true"]')?.closest('[data-slot]')?.dataset.slot;
    for (const el of map.querySelectorAll('.is-active')) el.classList.remove('is-active');
    for (const key of new Set([hoverKey, focusKey, opened].filter(Boolean))) {
      for (const el of map.querySelectorAll(`[data-slot="${key}"], [data-input="${key}"], [data-input-aliases~="${key}"]`)) el.classList.add('is-active');
    }
    for (const path of map.querySelectorAll('[data-input-fill]')) {
      if (path.closest('[data-input]').classList.contains('is-active')) {
        path.style.fill = 'currentColor'; path.style.fillOpacity = '0.15';
      } else {
        path.style.removeProperty('fill'); path.style.removeProperty('fill-opacity');
      }
    }
  };
  // Capture before the shared document-level outside handler can close the current menu.
  const pointer = event => {
    const input = event.target.closest?.('.xrb-controller-art [data-input]');
    pressed = input && map.contains(input) ? { key: input.dataset.input, open: ownerOf(input.dataset.input)?.querySelector('.dropdown-btn').getAttribute('aria-expanded') === 'true' } : null;
  };
  const draw = () => {
    const width = map.getBoundingClientRect().width;
    map.classList.toggle('is-stacked', width > 0 && width < STACK_BELOW);
    map.classList.toggle('is-lineless', width > 0 && width < LINES_BELOW);
  };
  const over = (e) => {
    const key = e.target.closest?.('[data-slot], [data-input]')?.closest('[data-slot]')?.dataset.slot ?? e.target.closest?.('[data-input]')?.dataset.input ?? null;
    if (e.type === 'focusin') focusKey = key; else hoverKey = key;
    highlight();
  };
  const out = (e) => {
    if (!map.contains(e.relatedTarget)) {
      if (e.type === 'focusout') focusKey = null; else hoverKey = null;
      highlight();
    }
  };
  const click = (e) => {
    const input = e.target.closest?.('.xrb-controller-art [data-input]');
    if (!input) return;
    const owner = ownerOf(input.dataset.input), button = owner?.querySelector('.dropdown-btn');
    const wasOpen = pressed?.key === input.dataset.input ? pressed.open : button?.getAttribute('aria-expanded') === 'true';
    pressed = null;
    if (button && !button.disabled) {
      e.preventDefault(); e.stopPropagation();
      if (wasOpen) closeDropdown(); else openDropdown(owner);
      highlight();
    }
  };
  const change = (e) => {
    const field = e.target.closest?.('.xrb-controller-menu input[data-slot-input]');
    const slot = field && slotOf(field.dataset.slotInput);
    if (slot) onChange?.(slot, field.value);
  };
  const view = map.ownerDocument.defaultView;
  view.addEventListener('pointerdown', pointer, true);
  const menus = new MutationObserver(highlight);
  menus.observe(map, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
  map.addEventListener('mouseover', over); map.addEventListener('focusin', over);
  map.addEventListener('mouseout', out); map.addEventListener('focusout', out);
  map.addEventListener('click', click); map.addEventListener('change', change);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => draw()) : null;
  observer?.observe(map);
  draw();
  for (const owner of map.querySelectorAll('.dropdown')) drawDropdown(owner);
  return () => {
    observer?.disconnect(); menus.disconnect();
    view.removeEventListener('pointerdown', pointer, true);
    map.removeEventListener('mouseover', over); map.removeEventListener('focusin', over);
    map.removeEventListener('mouseout', out); map.removeEventListener('focusout', out);
    map.removeEventListener('click', click); map.removeEventListener('change', change);
  };
}
