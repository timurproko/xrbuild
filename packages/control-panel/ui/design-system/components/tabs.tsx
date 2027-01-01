import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type HTMLAttributes, type KeyboardEvent, type ReactNode } from 'react';
import { iconSvg } from '../design-system.js';
import { applyTabOrder, navigateTab } from '../enhancers/tab-reorder.js';
import { Count } from './badge.tsx';
import { CollapseButton } from './card.tsx';
import { join, type XrbIconName } from './types.ts';

type DataAttrs = Record<`data-${string}`, string | undefined>;

export interface TabModel {
  key: string;
  label: string;
  /** The panel the tab controls (`aria-controls`). */
  panelId?: string;
  /** The tab's own id, where it is not `idPrefix` + key. */
  id?: string;
  dot?: 'warning' | 'neutral' | null;
  dotLabel?: string;
  /** Draws an icon beside the label. The strip's `icons` makes the stylesheet show the icon in place of the label. */
  icon?: XrbIconName;
  /** A count after the label. */
  count?: number | string;
  disabled?: boolean;
  /** Overrides the strip's tab class (a console tab is a status-bar item, not an `ds-tab`). */
  className?: string;
  ariaLabel?: string;
  tooltip?: string;
  /** Whether the tab is the shown one; defaults to `selected === key`. */
  selected?: boolean;
  /** Whether the Tab key reaches the tab; defaults to whether it is selected. */
  current?: boolean;
  /** The tab's whole content, in place of the label, icon and count. */
  content?: ReactNode;
  /** Anything else the tab carries: data attributes a page reads, drag and key handlers. */
  props?: ButtonHTMLAttributes<HTMLButtonElement> & DataAttrs;
}

export interface TabsProps {
  /** The strip's accessible name; the saved order is kept under it unless `order.id` names it. */
  label: string;
  stripId?: string;
  /** The strip's own class: `ds-tabs`, unless the strip is another kind of bar (the console's). */
  stripClass?: string;
  className?: string;
  /** The class of each tab: `ds-tab`. */
  tabClass?: string;
  hidden?: boolean;
  tabs: TabModel[];
  selected?: string | null;
  onSelect?(key: string): void;
  idPrefix?: string;
  /** The tab icons show in place of the labels. */
  icons?: boolean;
  /** A saved order under another name; one order for every page when `shared`. */
  order?: { id?: string; shared?: boolean };
  /** Arrow keys select, Home and End jump and Alt+Arrow moves a tab. Off where the page handles the keys itself. */
  keys?: boolean;
  /** Extra attributes on the strip, such as a data attribute a page's layout reads. */
  stripProps?: HTMLAttributes<HTMLDivElement> & DataAttrs;
  /** Told the tabs' keys in the order the strip shows them, each time the strip puts its saved order back. */
  onOrdered?(keys: string[]): void;
  /** The menu of tabs the strip had no room for, which the page draws; placed right after the tabs. */
  overflow?: ReactNode;
  /** The strip's trailing actions, such as a ⋮ menu: pushed to its end, centred on the tab row and inset like every card
   * header's icon. */
  actions?: ReactNode;
  /** What follows the tabs, before `actions`. */
  children?: ReactNode;
}

function Content({ tab }: { tab: TabModel }) {
  if (tab.content) return <>{tab.content}</>;
  const label = tab.dot || tab.icon ? <span className="ds-tab-label">{tab.label}</span> : tab.label;
  return <>
    {tab.icon ? <span className="ds-tab-icon" dangerouslySetInnerHTML={{ __html: iconSvg(tab.icon) }} /> : null}
    {label}
    {tab.count !== undefined ? <>{' '}<Count>{tab.count}</Count></> : null}
  </>;
}

/**
 * The panel's one tab strip: text, counts, status dots, icons, an overflow slot and trailing actions. The shared tab
 * enhancement (data-react-enhance) draws the sliding underline and makes the tabs draggable; the strip puts the order it
 * saved back when a redraw adds or removes a tab. Arrow keys select, Home and End jump, Alt+Left and Alt+Right move a tab.
 */
export function Tabs({ label, stripId, stripClass = 'ds-tabs', className, tabClass = 'ds-tab', hidden, tabs, selected = null, onSelect, onOrdered, idPrefix, icons, order, keys = true, stripProps, overflow, actions, children }: TabsProps) {
  const strip = useRef<HTMLDivElement>(null);
  const names = tabs.map(tab => tab.key).join(' ');
  // React leaves keyed tabs where a person's drag put them; a tab added or removed is placed by React's own order, so the
  // saved one is applied again then.
  useLayoutEffect(() => {
    if (!strip.current) return;
    applyTabOrder(strip.current);
    onOrdered?.([...strip.current.querySelectorAll<HTMLElement>(':scope > [role="tab"]')].map(tab => tab.dataset.tab!));
  }, [names]);
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!keys) return;
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    const next = tab && navigateTab(event.nativeEvent, tab);
    if (next && !(next as HTMLButtonElement).disabled) { onSelect?.(next.dataset.tab!); next.focus(); }
  };
  return (
    <div ref={strip} className={join(stripClass, className)} role="tablist" aria-label={label} data-ds-tabs-id={stripId} data-react-enhance="" data-ds-keep-hidden-order=""
      data-icon-tabs={icons ? '' : undefined} data-ds-tabs-order={order?.id} data-ds-tabs-order-shared={order?.shared ? '' : undefined} hidden={hidden} {...stripProps} onKeyDown={keydown}>
      {tabs.map(tab => {
        const isSelected = tab.selected ?? selected === tab.key;
        return (
          <button key={tab.key} type="button" className={tab.className ?? tabClass} id={tab.id ?? (idPrefix ? `${idPrefix}${tab.key}` : undefined)} data-tab={tab.key} role="tab" aria-controls={tab.panelId}
            aria-selected={isSelected} tabIndex={(tab.current ?? isSelected) ? 0 : -1} disabled={tab.disabled}
            aria-label={tab.ariaLabel ?? (tab.icon ? tab.label : undefined)} data-tooltip={tab.tooltip}
            data-dot={tab.dot ?? undefined} aria-description={tab.dot ? tab.dotLabel : undefined}
            {...tab.props} onClick={tab.props?.onClick ?? (() => onSelect?.(tab.key))}><Content tab={tab} /></button>
        );
      })}
      {overflow}
      {children}
      {actions ? <span className="ds-tab-action">{actions}</span> : null}
    </div>
  );
}

export interface SecondaryTabsProps {
  /** The strip's accessible name. */
  label: string;
  /** Per tab, `dot` draws a status dot after the label, as `Tabs` does, and `dotLabel` says what it means. */
  tabs: Array<Pick<TabModel, 'key' | 'label' | 'panelId' | 'id' | 'disabled' | 'tooltip' | 'dot' | 'dotLabel'>>;
  selected: string;
  onSelect(key: string): void;
  idPrefix?: string;
  className?: string;
}

/**
 * A small switch between the views of one section, such as Left and Right, under a card's own tabs. It is drawn like the
 * status bar's console tabs: muted labels, the chosen one on a subtle filled pill, no underline. Its tabs keep the order the
 * owner gives (data-ds-tab-pinned: never dragged); arrow keys select, Home and End jump. A tab may carry a status dot.
 */
export function SecondaryTabs({ label, tabs, selected, onSelect, idPrefix, className }: SecondaryTabsProps) {
  const keydown = (event: KeyboardEvent<HTMLDivElement>) => {
    const tab = (event.target as HTMLElement).closest<HTMLElement>('[role="tab"]');
    const next = tab && !event.altKey ? navigateTab(event.nativeEvent, tab) : null;
    if (next && !(next as HTMLButtonElement).disabled) { onSelect(next.dataset.tab!); next.focus(); }
  };
  return (
    <div className={join('ds-secondary-tabs', className)} role="tablist" aria-label={label} onKeyDown={keydown}>
      {tabs.map(tab => {
        const isSelected = selected === tab.key;
        return (
          <button key={tab.key} type="button" className="ds-secondary-tab" id={tab.id ?? (idPrefix ? `${idPrefix}${tab.key}` : undefined)} data-tab={tab.key} data-ds-tab-pinned=""
            role="tab" aria-controls={tab.panelId} aria-selected={isSelected} tabIndex={isSelected ? 0 : -1} disabled={tab.disabled} data-tooltip={tab.tooltip}
            data-dot={tab.dot ?? undefined} aria-description={tab.dot ? tab.dotLabel : undefined} onClick={() => onSelect(tab.key)}>
            {tab.dot ? <span className="ds-tab-label">{tab.label}</span> : tab.label}
          </button>
        );
      })}
    </div>
  );
}

type FoldingTabControlsProps = Omit<TabsProps, 'hidden' | 'children'> & {
  collapseName: string;
  collapseLabel: string;
  collapsed: boolean;
  onToggle(): void;
  children?: ReactNode;
};

/** A card header's tabs, shown while the card is folded, then what the owner adds and the chevron that folds the card. */
export function FoldingTabControls({ collapseName, collapseLabel, collapsed, onToggle, children, ...tabProps }: FoldingTabControlsProps) {
  return (
    <>
      {tabProps.tabs.length ? <Tabs {...tabProps} hidden={!collapsed} /> : null}
      {children}
      {tabProps.tabs.length ? (
        <CollapseButton name={collapseName} controls={tabProps.stripId!} collapsed={collapsed} onToggle={onToggle} label={collapseLabel} />
      ) : null}
    </>
  );
}
