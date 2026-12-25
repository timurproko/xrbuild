// The Hands side panel's tab strip and its "more tabs" menu, drawn by the shared Tabs component. The page's controller
// keeps the selected tab and what the layout moved into the menu; this only draws them and reports a choice.
import { useRef } from 'react';
import { MenuItem, Popover } from '../../design-system/composites/index.ts';
import { Tabs, type TabModel, type XrbIconName } from '../../design-system/components/index.ts';
import { HANDS_PAGE_PREFIX } from '../../state/hands-adjustments-store.ts';

export interface HandsTabSpec { key: string; label: string; icon: XrbIconName }
export const HANDS_TABS: readonly HandsTabSpec[] = [
  { key: 'setup', label: 'Setup', icon: 'settings' },
  { key: 'geometry', label: 'Transform', icon: 'transform' },
  { key: 'appearance', label: 'Display', icon: 'eye' },
  { key: 'post', label: 'Layers', icon: 'layers' },
];

/** The panel each tab controls: the page draws Setup and Layers, the adjustment editor draws Transform and Display under the page's prefix. */
const PANEL_IDS: Record<string, string> = { setup: 'hands-setup', geometry: `${HANDS_PAGE_PREFIX}-panel-geometry`, appearance: `${HANDS_PAGE_PREFIX}-panel-appearance`, post: 'hands-post-panel' };

export interface HandsTabsProps {
  selected: string;
  onSelect(key: string, options?: { focus?: boolean }): void;
  /** The tabs the layout moved into the "more" menu, in tab order. */
  overflow?: ReadonlyArray<{ key: string; label: string }>;
  dots?: Record<string, { dot: 'warning' | 'neutral'; label: string } | undefined>;
  tabs?: readonly HandsTabSpec[];
}

/**
 * The strip. hands-layout.js measures it: it shows every tab, switches the strip to icons and hides tabs by writing `hidden`
 * and `data-icon-tabs` itself, since a measurement cannot wait for a redraw. The menu lists the tabs it hid.
 */
export function HandsTabs({ selected, onSelect, overflow = [], dots = {}, tabs = HANDS_TABS }: HandsTabsProps) {
  const buttons = useRef(new Map<string, HTMLButtonElement | null>());
  const models: TabModel[] = tabs.map(tab => ({
    key: tab.key, label: tab.label, icon: tab.icon, id: `${HANDS_PAGE_PREFIX}-tab-${tab.key}`, panelId: PANEL_IDS[tab.key], dot: dots[tab.key]?.dot, dotLabel: dots[tab.key]?.label,
    props: { 'data-tab-label': tab.label, ref: (node: HTMLButtonElement | null) => { buttons.current.set(tab.key, node); } } as TabModel['props'],
  }));
  // A tab the layout hid is shown by it again once it is the selected one; the focus waits for that redraw.
  const choose = (key: string) => {
    onSelect(key, { focus: true });
    requestAnimationFrame(() => buttons.current.get(key)?.focus());
  };
  return (
    <Tabs label="Hand adjustments" stripId="hands-adjustments" className="hands-adjustment-tabs" tabs={models} selected={selected} onSelect={key => onSelect(key)}
      overflow={<TabMore items={overflow} onChoose={choose} />} />
  );
}

/** The menu of tabs that did not fit. The layout owns `hidden` on the wrapper: it measures with the control shown and hidden. */
function TabMore({ items, onChoose }: { items: ReadonlyArray<{ key: string; label: string }>; onChoose(key: string): void }) {
  return (
    <Popover icon="more" label="More tabs" wrapperClassName="hands-tab-more" hiddenAtFirst watch={items}>
      {close => items.map(item => <MenuItem key={item.key} onClick={() => { close(); onChoose(item.key); }}>{item.label}</MenuItem>)}
    </Popover>
  );
}
