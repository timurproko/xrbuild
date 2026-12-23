// The Hands side panel's tab strip and its "more tabs" menu. The strip draws its finished markup (the icon and label
// spans the compact layout switches between); selection stays with the adjustment editor, which adopts the strip.
import { useSyncExternalStore } from 'react';
import { iconSvg, type XrbIconName } from '../../design-system.js';
import { MenuItem, Popover } from '../composites/index.ts';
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
  const choose = (key: string, close: () => void) => {
    close();
    const tab = document.querySelector<HTMLElement>(`.hands-adjustment-tabs > [role="tab"][data-tab="${key}"]`);
    if (tab) { tab.hidden = false; tab.click(); tab.focus(); }
  };
  // hands-layout.js measures with the control shown and hidden, so it owns `hidden` on the wrapper; React sets it once.
  return (
    <Popover icon="more" label="More tabs" wrapperClassName="hands-tab-more" hiddenAtFirst watch={items}>
      {close => items.map(item => <MenuItem key={item.key} onClick={() => choose(item.key, close)}>{item.label}</MenuItem>)}
    </Popover>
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
