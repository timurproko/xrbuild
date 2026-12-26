// ds-controller-map: both controllers drawn with a colour-coded callout per input slot, each holding a menu of the
// choices that fit that slot. The slots and the slot logic are the runtime's CONTROLLER_SLOTS, slotValue and setSlotValue,
// served from the runtime (/sdk/controller-schemas.js), so nothing here repeats the list of inputs or actions.
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { controllerAnchors, controllerArtSvg, SLOT_GROUP } from '/shared/controller-art.js';
import { closeDropdown, drawDropdown, openDropdown } from '../../design-system/design-system.js';
import { Field } from '../../design-system/components/index.ts';
import { CONTROLLER_SLOTS, slotValue } from '/sdk/controller-schemas.js';

type Hand = 'left' | 'right';
interface Slot { hand: Hand; id: string; label: string; kind: string; choices: Array<{ id: string; label: string }> }
interface Action { id: string; label: string; kind: string }
type Bindings = Record<string, unknown>;

const HANDS: Hand[] = ['left', 'right'];

export interface ControllerMapProps {
  slots?: Slot[];
  bindings: Bindings;
  actions?: Action[];
  /** A built-in schema: the values show with disabled menus. */
  readOnly?: boolean;
  /** Only this hand's half (a tab that shows one controller); both when absent. */
  hand?: Hand | null;
  showHeading?: boolean;
  fieldGrid?: boolean;
  appId?: string | null;
  /** A menu choice: the slot and the chosen action's id. */
  onChange?: (slot: Slot, value: string) => void;
}

/** Widths below which the halves stack, and below which the leader lines give way to the colour dots alone. */
export const STACK_BELOW = 720, LINES_BELOW = 480;

/** One callout's menu: the choices that fit the slot, the app's own actions, and a mark on a value the schema does not declare. */
function menuModel(slot: Slot, value: string, actions: Action[]) {
  const own = actions.filter(a => a.kind === slot.kind);
  const core = slot.choices.filter(c => c.id !== 'none');
  const values = [...core.map(c => c.id), ...own.map(a => a.id)];
  const labels: Record<string, string> = Object.fromEntries([...slot.choices.map(c => [c.id, c.label]), ...own.map(a => [a.id, a.label])]);
  const groups: Record<string, string> = Object.fromEntries(own.map(a => [a.id, 'App actions']));
  const marks: Record<string, string> = {}, details: Record<string, string> = {};
  if (value === 'mixed') { values.unshift('mixed'); labels.mixed = 'Mixed'; details.mixed = 'Set by hand in the file'; marks.mixed = 'warn'; }
  else if (value !== 'none' && !values.includes(value)) {
    const declared = actions.find(a => a.id === value);
    values.push(value); labels[value] = declared?.label ?? value; groups[value] = 'App actions'; marks[value] = 'warn';
    details[value] = declared ? (declared.kind === 'axis' ? 'Axis action' : 'Button action') : 'Not declared by this app';
  }
  values.unshift('none');
  return { values, labels, groups, marks, details, own: own.length > 0 };
}

/** The hidden input holds the chosen value for the menu script, which writes it and sends `change`; React sets it only when the binding changes. */
function SlotInput({ value, id, name }: { value: string; id?: string; name: string }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => { if (input.current && input.current.value !== value) input.current.value = value; }, [value]);
  return <input ref={input} type="hidden" id={id} data-slot-input={name} defaultValue={value} />;
}

function Callout({ slot, bindings, actions, readOnly, appId }: { slot: Slot; bindings: Bindings; actions: Action[]; readOnly: boolean; appId: string | null }) {
  const group = (SLOT_GROUP as Record<string, string>)[slot.id];
  const reserved = slot.kind === 'reserved';
  const value = reserved ? 'reserved' : slotValue(bindings as never, slot as never) as string;
  const name = `${slot.hand}.${slot.id}`;
  const label = <span className="ds-controller-label"><span className="ds-controller-dot" aria-hidden="true" />{slot.label}</span>;
  let menu;
  if (reserved) {
    menu = <div className="dropdown ds-controller-menu" data-options="reserved" data-raw="1" data-labels={JSON.stringify({ reserved: 'Reserved by the system' })}>
      <input type="hidden" defaultValue="reserved" /><button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Right system button" disabled />
    </div>;
  } else {
    const model = menuModel(slot, value, actions);
    const aria = `${slot.hand === 'left' ? 'Left' : 'Right'} ${slot.label.replace(/^(.)/, c => c.toLowerCase()).replace(/^([a-z]) button$/, (_m, l) => `${l.toUpperCase()} button`)}`;
    // Reattach the dropdown after a form redraw without giving the binding a name that submits with the manifest.
    const identity = appId == null ? undefined : `controller-binding:${encodeURIComponent(appId)}:${name}`;
    const marked = Object.keys(model.marks).length > 0;
    menu = <div className="dropdown ds-controller-menu" data-options={model.values.join('|')} data-raw="1" data-labels={JSON.stringify(model.labels)}
      data-groups={model.own || model.groups[value] ? JSON.stringify(model.groups) : undefined} data-marks={marked ? JSON.stringify(model.marks) : undefined} data-details={marked ? JSON.stringify(model.details) : undefined}>
      <SlotInput value={value} id={identity} name={name} />
      <button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label={aria} disabled={readOnly} />
    </div>;
  }
  return <div className="ds-controller-callout" data-slot={name} data-group={group} data-reserved={reserved ? '' : undefined}><Field label={label} as="div">{menu}</Field></div>;
}

/** Keeps each input colour together, then follows drawing height within the group. */
function orderedSlots(hand: Hand, slots: Slot[]) {
  const anchors = controllerAnchors(hand) as Record<string, { y: number } | undefined>, groups = ['stick', 'face', 'system', 'trigger', 'grip'];
  return slots.filter(s => s.hand === hand).map((s, i) => [s, groups.indexOf((SLOT_GROUP as Record<string, string>)[s.id]!), anchors[s.id]?.y ?? Infinity, i] as const)
    .sort((a, b) => a[1] - b[1] || a[2] - b[2] || a[3] - b[3]).map(([s]) => s);
}

function Half({ hand, slots, bindings, actions, readOnly, showHeading, fieldGrid, appId }: Required<Pick<ControllerMapProps, 'showHeading' | 'fieldGrid' | 'readOnly'>> & { hand: Hand; slots: Slot[]; bindings: Bindings; actions: Action[]; appId: string | null }) {
  const title = hand === 'left' ? 'Left' : 'Right';
  // The art is a fixed drawing: made once per hand so a redraw never rewrites it and drops the highlight set on its inputs.
  const art = useMemo(() => controllerArtSvg(hand) as string, [hand]);
  return (
    <section className={`ds-controller-half${fieldGrid ? ' settings-grid' : ''}`} data-hand={hand} aria-label={`${title} controller`}>
      {showHeading ? <h3 className="ds-section-label">{title} controller</h3> : null}
      <div className="ds-controller-callouts">{orderedSlots(hand, slots).map(slot => <Callout key={`${slot.hand}.${slot.id}`} slot={slot} bindings={bindings} actions={actions} readOnly={readOnly} appId={appId} />)}</div>
      <div className="ds-controller-figure" dangerouslySetInnerHTML={{ __html: art }} />
    </section>
  );
}

/**
 * Both controllers (or one), with the wiring that makes them one control: hover or focus on a callout highlights its
 * input, a click on an input opens its menu, the leader lines follow the layout, and a menu choice calls `onChange`.
 */
export function ControllerMap({ slots = CONTROLLER_SLOTS as unknown as Slot[], bindings, actions = [], readOnly = false, hand = null, showHeading = true, fieldGrid = false, appId = null, onChange }: ControllerMapProps) {
  const map = useRef<HTMLDivElement>(null), latest = useRef({ slots, onChange });
  latest.current = { slots, onChange };
  // The dropdown script draws each menu's button from its data attributes, so it runs again after every draw.
  useLayoutEffect(() => { for (const owner of map.current!.querySelectorAll('.dropdown')) drawDropdown(owner); });
  useEffect(() => {
    const root = map.current!;
    let hoverKey: string | null = null, focusKey: string | null = null, pressed: { key: string; open: boolean } | null = null;
    const ownerOf = (key: string) => root.querySelector<HTMLElement>(`.ds-controller-callout[data-slot="${key}"] .dropdown`);
    const highlight = () => {
      const opened = root.querySelector<HTMLElement>('.dropdown-btn[aria-expanded="true"]')?.closest<HTMLElement>('[data-slot]')?.dataset.slot;
      for (const el of root.querySelectorAll('.is-active')) el.classList.remove('is-active');
      for (const key of new Set([hoverKey, focusKey, opened].filter(Boolean) as string[])) {
        for (const el of root.querySelectorAll(`[data-slot="${key}"], [data-input="${key}"], [data-input-aliases~="${key}"]`)) el.classList.add('is-active');
      }
      for (const path of root.querySelectorAll<SVGElement>('[data-input-fill]')) {
        if (path.closest('[data-input]')!.classList.contains('is-active')) { path.style.fill = 'currentColor'; path.style.fillOpacity = '0.15'; }
        else { path.style.removeProperty('fill'); path.style.removeProperty('fill-opacity'); }
      }
    };
    // Capture before the shared document-level outside handler can close the current menu.
    const pointer = (event: Event) => {
      const input = (event.target as Element).closest?.<HTMLElement>('.ds-controller-art [data-input]');
      pressed = input && root.contains(input) ? { key: input.dataset.input!, open: ownerOf(input.dataset.input!)?.querySelector('.dropdown-btn')?.getAttribute('aria-expanded') === 'true' } : null;
    };
    const over = (event: Event) => {
      const target = event.target as Element;
      const key = target.closest?.('[data-slot], [data-input]')?.closest<HTMLElement>('[data-slot]')?.dataset.slot ?? target.closest?.<HTMLElement>('[data-input]')?.dataset.input ?? null;
      if (event.type === 'focusin') focusKey = key; else hoverKey = key;
      highlight();
    };
    const out = (event: Event) => {
      if (!root.contains((event as MouseEvent).relatedTarget as Node | null)) {
        if (event.type === 'focusout') focusKey = null; else hoverKey = null;
        highlight();
      }
    };
    const click = (event: Event) => {
      const input = (event.target as Element).closest?.<HTMLElement>('.ds-controller-art [data-input]');
      if (!input) return;
      const owner = ownerOf(input.dataset.input!), button = owner?.querySelector<HTMLButtonElement>('.dropdown-btn');
      const down = pressed as { key: string; open: boolean } | null, wasOpen = down && down.key === input.dataset.input ? down.open : button?.getAttribute('aria-expanded') === 'true';
      pressed = null;
      if (owner && button && !button.disabled) {
        event.preventDefault(); event.stopPropagation();
        if (wasOpen) closeDropdown(); else openDropdown(owner);
        highlight();
      }
    };
    const change = (event: Event) => {
      const field = (event.target as Element).closest?.<HTMLInputElement>('.ds-controller-menu input[data-slot-input]');
      const slot = field && latest.current.slots.find(s => `${s.hand}.${s.id}` === field.dataset.slotInput);
      if (slot) latest.current.onChange?.(slot, field.value);
    };
    const view = root.ownerDocument.defaultView!;
    view.addEventListener('pointerdown', pointer, true);
    const menus = new MutationObserver(highlight);
    menus.observe(root, { subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
    root.addEventListener('mouseover', over); root.addEventListener('focusin', over);
    root.addEventListener('mouseout', out); root.addEventListener('focusout', out);
    root.addEventListener('click', click); root.addEventListener('change', change);
    return () => {
      menus.disconnect();
      view.removeEventListener('pointerdown', pointer, true);
      root.removeEventListener('mouseover', over); root.removeEventListener('focusin', over);
      root.removeEventListener('mouseout', out); root.removeEventListener('focusout', out);
      root.removeEventListener('click', click); root.removeEventListener('change', change);
    };
  }, []);
  useEffect(() => {
    const root = map.current!;
    const layout = () => {
      const width = root.getBoundingClientRect().width;
      root.classList.toggle('is-stacked', width > 0 && width < STACK_BELOW);
      root.classList.toggle('is-lineless', width > 0 && width < LINES_BELOW);
    };
    layout();
    if (typeof ResizeObserver !== 'function') return;
    const observer = new ResizeObserver(layout);
    observer.observe(root);
    return () => observer.disconnect();
  });
  return (
    <div ref={map} className={`ds-controller-map${readOnly ? ' is-read-only' : ''}`}>
      {(hand ? [hand] : HANDS).map(side => <Half key={side} hand={side} slots={slots} bindings={bindings} actions={actions} readOnly={readOnly} showHeading={showHeading} fieldGrid={fieldGrid} appId={appId} />)}
    </div>
  );
}
