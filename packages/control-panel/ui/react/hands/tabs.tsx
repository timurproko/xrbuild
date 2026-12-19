// The Hands side panel's tab strip and its "more tabs" menu. The strip draws its finished markup (the icon and label
// spans the compact layout switches between); selection stays with the adjustment editor, which adopts the strip.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { iconSvg, openFloating, positionFloating, type XrbIconName } from '../../design-system.js';
import { menuKeyboard } from '../../menu-keyboard.js';
import { createStore } from '../store.ts';

export interface HandsTabSpec { key: string; label: string; icon: XrbIconName }
export const HANDS_TABS: readonly HandsTabSpec[] = [
  { key: 'setup', label: 'Setup', icon: 'settings' },
  { key: 'geometry', label: 'Transform', icon: 'transform' },
  { key: 'appearance', label: 'Display', icon: 'eye' },
  { key: 'post', label: 'Layers', icon: 'layers' },
];

/** The tabs the layout moved into the "more" menu, in tab order. */
export interface OverflowModel { items: Array<{ key: string; label: string }> }
export const overflowStore = createStore<OverflowModel>();
const NO_ITEMS: OverflowModel['items'] = [];
const overflowItems = () => overflowStore.getSnapshot().model?.items ?? NO_ITEMS;

function TabMore() {
  const items = useSyncExternalStore(overflowStore.subscribe, overflowItems, () => NO_ITEMS);
  const owner = useRef<HTMLSpanElement>(null), button = useRef<HTMLButtonElement>(null), menu = useRef<HTMLDivElement>(null);
  const place = () => { if (menu.current && !menu.current.hidden && button.current) positionFloating(menu.current, { anchor: button.current, align: 'end' }); };
  const close = (focus = false) => {
    if (!menu.current || menu.current.hidden) return;
    menu.current.hidden = true; button.current?.setAttribute('aria-expanded', 'false');
    if (focus) button.current?.focus();
  };
  useEffect(() => {
    const outside = (event: PointerEvent) => { if (menu.current && !menu.current.hidden && !owner.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', place, { capture: true });
    return () => { document.removeEventListener('pointerdown', outside, true); document.removeEventListener('scroll', place, { capture: true }); };
  }, []);
  useEffect(place, [items]);
  const toggle = () => {
    const popup = menu.current, anchor = button.current;
    if (!popup || !anchor) return;
    if (!popup.hidden) { close(); return; }
    anchor.setAttribute('aria-expanded', 'true'); openFloating(popup, { anchor, align: 'end' });
  };
  const choose = (key: string) => {
    close();
    const tab = document.querySelector<HTMLElement>(`.hands-adjustment-tabs > [role="tab"][data-tab="${key}"]`);
    if (tab) { tab.hidden = false; tab.click(); tab.focus(); }
  };
  // hands-layout.js measures with the control shown and hidden, so it owns `hidden` on the wrapper; React sets it once.
  return (
    <span ref={owner} className="hands-tab-more" hidden>
      <button ref={button} type="button" className="xrb-icon-button" aria-label="More tabs" aria-haspopup="menu" aria-expanded="false" data-no-tooltip onClick={toggle}
        dangerouslySetInnerHTML={{ __html: iconSvg('more') }} />
      <div ref={menu} className="menu xrb-menu" role="menu" aria-label="More tabs" hidden onKeyDown={event => menuKeyboard(event.nativeEvent, event.currentTarget, () => close(true))}>
        {items.map(item => <button key={item.key} type="button" role="menuitem" onClick={() => choose(item.key)}>{item.label}</button>)}
      </div>
    </span>
  );
}

/** The strip, with `selected` marking the tab shown at first paint (later selection belongs to the adjustment editor). */
export function HandsTabs({ selected, tabs = HANDS_TABS }: { selected: string; tabs?: readonly HandsTabSpec[] }) {
  return (
    <div className="xrb-tabs hands-adjustment-tabs" role="tablist" aria-label="Hand adjustments" data-xrb-tabs-id="hands-adjustments">
      {tabs.map(tab => (
        <button key={tab.key} type="button" className="xrb-tab" role="tab" data-tab={tab.key} aria-selected={selected === tab.key} tabIndex={selected === tab.key ? 0 : -1}
          aria-label={tab.label} data-tab-label={tab.label}>
          <span className="xrb-tab-icon" dangerouslySetInnerHTML={{ __html: iconSvg(tab.icon) }} />
          <span className="xrb-tab-label">{tab.label}</span>
        </button>
      ))}
      <TabMore />
    </div>
  );
}
