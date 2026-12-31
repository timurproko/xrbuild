// The status bar along the bottom of every panel page. From the left: More, then, once the console exists, its Jobs, Logs,
// Debug and contributed tabs that the person keeps shown (More lists a checkbox for each). From the right: the maintenance
// chips, the "Rebuilding" or "Updating" label that takes a chip's place while its job runs (or "Exporting" beside them
// during a source export) and the "Reloading" label. status-bar.js and console.ts decide what each part shows and publish
// it here; this file draws it with the ids, classes and data attributes the panel's tests and styles read.
import { useId } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createStore, useStore } from '../../state/store.ts';
import { iconSvg } from '../../design-system/design-system.js';
import { Tabs, type TabModel } from '../../design-system/components/index.ts';
import { MenuItem } from '../../design-system/composites/index.ts';
import { sharedTabOrder } from '../../design-system/enhancers/tab-reorder.js';

export interface StatusItemView { id: string; label: string; inMenu: boolean; hidden: boolean; needed: boolean; disabled: boolean; tooltip: string; ariaLabel: string }
export interface MoreItemView { id: string; label: string; disabled: boolean; tooltip: string }
export interface StatusBarModel {
  moreExpanded: boolean;
  items: StatusItemView[];
  moreItems: MoreItemView[];
  reloading: { hidden: boolean; tooltip?: string; label: string };
  /** Rebuilding or Updating, shown with a spinner in the maintenance item's place while that job runs, or Exporting during a source export. */
  working: { hidden: boolean; tooltip?: string; label: string };
}
/** `shown`: the person keeps the tab in the bar (its checkbox in More is ticked). */
export interface ConsoleTabView { id: string; label: string; shown: boolean; selected: boolean; current: boolean; tooltip: string; ariaLabel?: string; busy?: number; alert?: boolean; disabled?: boolean }
export interface StatusBarHandlers {
  more(): void;
  item(id: string): void;
  moreItem(id: string): void;
  tab(id: string): void;
  tabKey(event: KeyboardEvent, button: HTMLElement): void;
  /** A console tab's checkbox in More: show the tab in the bar or hide it. */
  showTab(id: string, shown: boolean): void;
}

interface Stores {
  bar: ReturnType<typeof createStore<StatusBarModel>>;
  tabs: ReturnType<typeof createStore<ConsoleTabView[]>>;
  order: ReturnType<typeof createStore<string[]>>;
}

const CONSOLE_ORDER = 'console';
/** Unknown tabs follow the saved tabs in their original order. */
function inSavedOrder(tabs: ConsoleTabView[], order: string[]) {
  const rank = (tab: ConsoleTabView) => { const at = order.indexOf(tab.id); return at < 0 ? order.length + tabs.indexOf(tab) : at; };
  return [...tabs].sort((a, b) => rank(a) - rank(b));
}

function ConsoleTabs({ tabs, order, handlers }: { tabs: ConsoleTabView[]; order: string[]; handlers: StatusBarHandlers }) {
  const shown = tabs.filter(tab => tab.shown);
  if (!shown.length) return null;
  // The strip keeps one Tab stop: while the console's current tab is hidden, the first shown tab takes it.
  const stop = shown.some(tab => tab.current) ? null : inSavedOrder(shown, order)[0].id;
  const models: TabModel[] = shown.map(tab => ({
    key: tab.id, label: tab.label, id: `activity-${tab.id}-tab`, panelId: `activity-${tab.id}`, className: 'ds-status-item ds-console-item',
    selected: tab.selected, current: tab.current || tab.id === stop, ariaLabel: tab.ariaLabel, tooltip: tab.tooltip, disabled: tab.disabled,
    props: { 'data-console-item': tab.id, onKeyDown: event => handlers.tabKey(event.nativeEvent, event.currentTarget) },
    content: <>
      <span>{tab.label}</span>
      {tab.id === 'jobs' && tab.busy ? <span className="ds-console-count" aria-hidden="true">{tab.busy}</span> : null}
      {tab.id === 'log' ? <span className="ds-console-alert" hidden={!tab.alert} aria-hidden="true"></span> : null}
    </>,
  }));
  return <Tabs label="Console" stripClass="ds-console-tabs" order={{ id: CONSOLE_ORDER, shared: true }} keys={false} tabs={models} onSelect={handlers.tab} />;
}

function Bar({ stores, handlers }: { stores: Stores; handlers: StatusBarHandlers }) {
  const { model } = useStore(stores.bar);
  const tabs = useStore(stores.tabs).model;
  const order = useStore(stores.order).model;
  if (!model) return null;
  return <>
    <button type="button" className="ds-status-item ds-status-more" data-status-menu="more" aria-label="More actions" aria-haspopup="menu" aria-expanded={model.moreExpanded} data-tooltip="More actions"
      onClick={handlers.more} dangerouslySetInnerHTML={{ __html: iconSvg('more-vertical') }} />
    {tabs ? <ConsoleTabs tabs={tabs} order={order ?? []} handlers={handlers} /> : null}
    <span className="ds-status-spacer" aria-hidden="true"></span>
    {model.items.filter(item => !item.inMenu).map(item => (
      <button key={item.id} type="button" className="ds-status-item" data-status-item={item.id} data-needed={String(item.needed)} aria-disabled={item.disabled} aria-label={item.ariaLabel} data-tooltip={item.tooltip} hidden={item.hidden}
        onClick={() => handlers.item(item.id)}>
        <span className="ds-status-item-dot" aria-hidden="true"></span><span>{item.label}</span>
      </button>
    ))}
    <span className="ds-status-item ds-status-reloading" data-status-working="" role="status" hidden={model.working.hidden} data-tooltip={model.working.tooltip}>
      <span className="ds-status-reloading-spinner" aria-hidden="true"></span><span>{model.working.label}</span>
    </span>
    <span className="ds-status-item ds-status-reloading" data-status-reloading="" role="status" hidden={model.reloading.hidden} data-tooltip={model.reloading.tooltip}>
      <span className="ds-status-reloading-spinner" aria-hidden="true"></span><span>{model.reloading.label}</span>
    </span>
  </>;
}

function MoreMenu({ stores, handlers }: { stores: Stores; handlers: StatusBarHandlers }) {
  const panelsLabel = useId();
  const { model } = useStore(stores.bar);
  const tabs = useStore(stores.tabs).model;
  const order = useStore(stores.order).model;
  if (!model) return null;
  const maintenance = model.items.filter(item => item.inMenu);
  return <>
    {tabs?.length ? <>
      <div role="group" aria-labelledby={panelsLabel}>
        <span className="label" id={panelsLabel}>Panels</span>
        {inSavedOrder(tabs, order ?? []).map(tab => (
          <button key={tab.id} type="button" role="menuitemcheckbox" className="ds-status-show" aria-checked={tab.shown} data-status-show={tab.id}
            onClick={() => handlers.showTab(tab.id, !tab.shown)}>
            <span className="ds-status-show-box" aria-hidden="true"></span><span>{tab.label}</span>
          </button>
        ))}
      </div>
    </> : null}
    {tabs?.length && (model.moreItems.length || maintenance.some(item => !item.hidden)) ? <hr /> : null}
    {model.moreItems.map(entry => (
      <MenuItem key={entry.id} data-status-more={entry.id} aria-disabled={entry.disabled} data-tooltip={entry.tooltip} onClick={() => handlers.moreItem(entry.id)}>{entry.label}</MenuItem>
    ))}
    {maintenance.map(item => (
      <MenuItem key={item.id} data-status-item={item.id} data-needed={String(item.needed)} aria-disabled={item.disabled} aria-label={item.ariaLabel} data-tooltip={item.tooltip} hidden={item.hidden}
        onClick={() => handlers.item(item.id)}>{item.label}</MenuItem>
    ))}
  </>;
}

export interface StatusBarView {
  publish(model: StatusBarModel): void;
  /** The console's tabs, drawn after More and listed with a checkbox each in More's menu; null removes them. */
  publishTabs(tabs: ConsoleTabView[] | null): void;
  /** The console adds the handlers for its tabs once it exists. */
  setHandlers(next: Partial<StatusBarHandlers>): void;
  dispose(): void;
}

/** Draws the bar into `bar` and the More menu's items into `menu`; both exist, with their classes, before this runs. */
export function drawStatusBar(bar: HTMLElement, menu: HTMLElement, handlers: StatusBarHandlers): StatusBarView {
  const stores: Stores = { bar: createStore<StatusBarModel>(), tabs: createStore<ConsoleTabView[]>(), order: createStore<string[]>() };
  stores.order.publish(sharedTabOrder(CONSOLE_ORDER));
  const roots = [createRoot(bar), createRoot(menu)];
  // The event's full order includes hidden tabs, which have checkboxes but no tab nodes to read.
  const reordered = (event: Event) => {
    const { savedOrder } = (event as CustomEvent<{ savedOrder: string[] }>).detail;
    flushSync(() => stores.order.publish(savedOrder));
  };
  bar.addEventListener('ds-tabs-reordered', reordered);
  flushSync(() => {
    roots[0].render(<Bar stores={stores} handlers={handlers} />);
    roots[1].render(<MoreMenu stores={stores} handlers={handlers} />);
  });
  return {
    publish: model => flushSync(() => stores.bar.publish(model)),
    publishTabs: tabs => flushSync(() => stores.tabs.publish(tabs)),
    setHandlers: next => { Object.assign(handlers, next); },
    dispose() {
      bar.removeEventListener('ds-tabs-reordered', reordered);
      for (const root of roots) root.unmount();
    },
  };
}
