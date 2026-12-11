// xrb-controller-map: both controllers drawn with a colour-coded callout per input slot, each holding a menu of the
// choices that fit that slot. The slots and the slot logic are the runtime's CONTROLLER_SLOTS, slotValue and setSlotValue,
// served from the runtime (/sdk/controller-schemas.js), so nothing here repeats the list of inputs or actions.
import { controllerAnchors, controllerArtSvg, SLOT_GROUP } from '/controller-art.js';
import { openDropdown, refreshDropdown } from '/design-system.js';
import { CONTROLLER_SLOTS, setSlotValue, slotValue } from '/sdk/controller-schemas.js';

const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const HANDS = ['left', 'right'];
export { setSlotValue, slotValue };

function calloutMenu(slot, value, actions, readOnly) {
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
  values.push('none');
  const name = `${slot.hand}.${slot.id}`, aria = `${slot.hand === 'left' ? 'Left' : 'Right'} ${slot.label.replace(/^(.)/, (c) => c.toLowerCase()).replace(/^([a-z]) button$/, (_m, l) => `${l.toUpperCase()} button`)}`;
  return `<div class="dropdown xrb-controller-menu" data-options="${esc(values.join('|'))}" data-raw="1" data-labels="${esc(JSON.stringify(labels))}"${own.length || groups[value] ? ` data-groups="${esc(JSON.stringify(groups))}"` : ''}${Object.keys(marks).length ? ` data-marks="${esc(JSON.stringify(marks))}" data-details="${esc(JSON.stringify(details))}"` : ''}>
    <input type="hidden" data-slot-input="${esc(name)}" value="${esc(value)}"><button type="button" class="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(aria)}"${readOnly ? ' disabled' : ''}></button></div>`;
}

function callout(slot, bindings, actions, readOnly) {
  const group = SLOT_GROUP[slot.id];
  const body = slot.kind === 'reserved'
    ? '<span class="xrb-controller-reserved">Reserved by the system</span>'
    : calloutMenu(slot, slotValue(bindings, slot), actions, readOnly);
  return `<div class="xrb-controller-callout" data-slot="${slot.hand}.${slot.id}" data-group="${group}"${slot.kind === 'reserved' ? ' data-reserved' : ''}>
    <span class="xrb-controller-dot" aria-hidden="true"></span><span class="xrb-controller-label">${esc(slot.label)}</span>${body}</div>`;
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
export function controllerMapHtml({ slots = CONTROLLER_SLOTS, bindings, actions = [], readOnly = false, hand = null, showHeading = true }) {
  const half = (hand) => `<section class="xrb-controller-half" data-hand="${hand}" aria-label="${hand === 'left' ? 'Left' : 'Right'} controller">
    ${showHeading ? `<h3 class="xrb-section-label">${hand === 'left' ? 'Left' : 'Right'} controller</h3>` : ''}
    <div class="xrb-controller-callouts">${orderedSlots(hand, slots).map((s) => callout(s, bindings, actions, readOnly)).join('')}</div>
    <div class="xrb-controller-figure">${controllerArtSvg(hand)}</div></section>`;
  return `<div class="xrb-controller-map${readOnly ? ' is-read-only' : ''}"><svg class="xrb-controller-lines" aria-hidden="true" focusable="false"></svg>${(hand ? [hand] : HANDS).map(half).join('')}</div>`;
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
  const lines = map.querySelector('.xrb-controller-lines');
  const slotOf = (key) => slots?.find((s) => `${s.hand}.${s.id}` === key);
  const highlight = (key) => {
    for (const el of map.querySelectorAll('.is-active')) el.classList.remove('is-active');
    if (!key) return;
    for (const el of map.querySelectorAll(`[data-slot="${key}"], [data-input="${key}"]`)) el.classList.add('is-active');
  };
  const draw = () => {
    const width = map.getBoundingClientRect().width;
    map.classList.toggle('is-stacked', width > 0 && width < STACK_BELOW);
    map.classList.toggle('is-lineless', width > 0 && width < LINES_BELOW);
    if (map.classList.contains('is-lineless') || !width) { lines.replaceChildren(); return; }
    const box = map.getBoundingClientRect(), parts = [];
    lines.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
    lines.setAttribute('width', String(box.width)); lines.setAttribute('height', String(box.height));
    for (const half of map.querySelectorAll('.xrb-controller-half')) {
      const hand = half.dataset.hand, art = half.querySelector('.xrb-controller-art'), anchors = controllerAnchors(hand);
      const matrix = art?.getScreenCTM?.();
      if (!matrix) continue;
      const artBox = art.getBoundingClientRect(), artLeft = artBox.left < half.querySelector('.xrb-controller-callouts').getBoundingClientRect().left;
      for (const row of half.querySelectorAll('.xrb-controller-callout')) {
        const slot = row.dataset.slot.split('.')[1], anchor = anchors[slot];
        if (!anchor) continue;
        const point = new DOMPoint(anchor.x, anchor.y).matrixTransform(matrix);
        const control = row.querySelector('.dropdown, .xrb-controller-reserved') ?? row;
        const rect = control.getBoundingClientRect();
        const startX = (artLeft ? rect.left : rect.right) - box.left, startY = rect.top + rect.height / 2 - box.top;
        const bendX = startX + (artLeft ? -10 : 10);
        const end = { x: point.x - box.left, y: point.y - box.top };
        parts.push(`<g class="xrb-controller-line" data-slot="${row.dataset.slot}" data-group="${row.dataset.group}"><polyline points="${startX.toFixed(1)},${startY.toFixed(1)} ${bendX.toFixed(1)},${startY.toFixed(1)} ${end.x.toFixed(1)},${end.y.toFixed(1)}"/><circle cx="${end.x.toFixed(1)}" cy="${end.y.toFixed(1)}" r="2.6"/></g>`);
      }
    }
    lines.innerHTML = parts.join('');
  };
  const over = (e) => highlight(e.target.closest?.('[data-slot], [data-input]')?.closest('[data-slot]')?.dataset.slot ?? e.target.closest?.('[data-input]')?.dataset.input ?? null);
  const out = (e) => { if (!map.contains(e.relatedTarget)) highlight(null); };
  const click = (e) => {
    const input = e.target.closest?.('.xrb-controller-art [data-input]');
    if (!input) return;
    const owner = map.querySelector(`.xrb-controller-callout[data-slot="${input.dataset.input}"] .dropdown`);
    if (owner && !owner.querySelector('.dropdown-btn').disabled) { e.stopPropagation(); openDropdown(owner); }
  };
  const change = (e) => {
    const field = e.target.closest?.('.xrb-controller-menu input[data-slot-input]');
    const slot = field && slotOf(field.dataset.slotInput);
    if (slot) onChange?.(slot, field.value);
  };
  map.addEventListener('mouseover', over); map.addEventListener('focusin', over);
  map.addEventListener('mouseout', out); map.addEventListener('focusout', out);
  map.addEventListener('click', click); map.addEventListener('change', change);
  const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => draw()) : null;
  observer?.observe(map);
  draw();
  for (const owner of map.querySelectorAll('.dropdown')) refreshDropdown?.(owner);
  return () => {
    observer?.disconnect();
    map.removeEventListener('mouseover', over); map.removeEventListener('focusin', over);
    map.removeEventListener('mouseout', out); map.removeEventListener('focusout', out);
    map.removeEventListener('click', click); map.removeEventListener('change', change);
  };
}
