// The status bar along the bottom of every panel page: More, the maintenance chips, the "Rebuilding" or "Updating"
// label that takes a chip's place while its job runs (or "Exporting" beside them during a source export), the
// "Reloading" label and, once the console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide
// what each part shows and publish it here; this file draws it with the ids, classes and data attributes the panel's
// tests and styles read.
// The status bar along the bottom of every panel page: More, the maintenance chips, the "Rebuilding" or "Updating"
// label that takes a chip's place while its job runs (or "Exporting" beside them during a source export), the
// "Reloading" label and, once the console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide
// what each part shows and publish it here; this file draws it with the ids, classes and data attributes the panel's
// tests and styles read.
// The status bar along the bottom of every panel page: More, the maintenance chips, the "Rebuilding" or "Updating"
// label that takes a chip's place while its job runs (or "Exporting" beside them during a source export), the
// "Reloading" label and, once the console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide
// what each part shows and publish it here; this file draws it with the ids, classes and data attributes the panel's
// tests and styles read.
// The status bar along the bottom of every panel page: More, the maintenance chips, the "Rebuilding" or "Updating"
// label that takes a chip's place while its job runs (or "Exporting" beside them during a source export), the
// "Reloading" label and, once the console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide
// what each part shows and publish it here; this file draws it with the ids, classes and data attributes the panel's
// tests and styles read.
// The status bar along the bottom of every panel page: More, the maintenance chips, the "Rebuilding" or "Updating"
// label that takes a chip's place while its job runs (or "Exporting" beside them during a source export), the
// "Reloading" label and, once the console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide
// what each part shows and publish it here; this file draws it with the ids, classes and data attributes the panel's
// tests and styles read.
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createStore, useStore } from '../store.ts';
import { iconSvg } from '../../design-system.js';
import { Tabs, type TabModel } from '../design-system/index.ts';
import { MenuItem } from '../composites/index.ts';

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
export interface ConsoleTabView { id: string; label: string; selected: boolean; current: boolean; tooltip: string; ariaLabel?: string; busy?: number; alert?: boolean }
export interface StatusBarHandlers {
  more(): void;
  item(id: string): void;
  moreItem(id: string): void;
  tab(id: string): void;
  tabKey(event: KeyboardEvent, button: HTMLElement): void;
}

interface Stores { bar: ReturnType<typeof createStore<StatusBarModel>>; tabs: ReturnType<typeof createStore<ConsoleTabView[]>> }

function ConsoleTabs({ tabs, handlers }: { tabs: ConsoleTabView[]; handlers: StatusBarHandlers }) {
  const models: TabModel[] = tabs.map(tab => ({
    key: tab.id, label: tab.label, id: `activity-${tab.id}-tab`, panelId: `activity-${tab.id}`, className: 'xrb-status-item xrb-console-item',
    selected: tab.selected, current: tab.current, ariaLabel: tab.ariaLabel, tooltip: tab.tooltip,
    props: { 'data-console-item': tab.id, onKeyDown: event => handlers.tabKey(event.nativeEvent, event.currentTarget) },
    content: <>
      <span>{tab.label}</span>
      {tab.id === 'jobs' ? <span className="xrb-console-count" hidden={!tab.busy}>{tab.busy ?? ''}</span> : null}
      {tab.id === 'log' ? <span className="xrb-console-alert" hidden={!tab.alert} aria-hidden="true"></span> : null}
    </>,
  }));
  return <>
    <span className="xrb-status-spacer" aria-hidden="true"></span>
    <Tabs label="Console" stripClass="xrb-console-tabs" order={{ id: 'console', shared: true }} keys={false} tabs={models} onSelect={handlers.tab} />
  </>;
}

function Bar({ stores, handlers }: { stores: Stores; handlers: StatusBarHandlers }) {
  const { model } = useStore(stores.bar);
  const tabs = useStore(stores.tabs).model;
  if (!model) return null;
  return <>
    <button type="button" className="xrb-status-item xrb-status-more" data-status-menu="more" aria-label="More actions" aria-haspopup="menu" aria-expanded={model.moreExpanded} data-tooltip="More actions"
      onClick={handlers.more} dangerouslySetInnerHTML={{ __html: iconSvg('more-vertical') }} />
    {model.items.filter(item => !item.inMenu).map(item => (
      <button key={item.id} type="button" className="xrb-status-item" data-status-item={item.id} data-needed={String(item.needed)} aria-disabled={item.disabled} aria-label={item.ariaLabel} data-tooltip={item.tooltip} hidden={item.hidden}
        onClick={() => handlers.item(item.id)}>
        <span className="xrb-status-item-dot" aria-hidden="true"></span><span>{item.label}</span>
      </button>
    ))}
    <span className="xrb-status-item xrb-status-reloading" data-status-working="" role="status" hidden={model.working.hidden} data-tooltip={model.working.tooltip}>
      <span className="xrb-status-reloading-spinner" aria-hidden="true"></span><span>{model.working.label}</span>
    </span>
    <span className="xrb-status-item xrb-status-reloading" data-status-reloading="" role="status" hidden={model.reloading.hidden} data-tooltip={model.reloading.tooltip}>
      <span className="xrb-status-reloading-spinner" aria-hidden="true"></span><span>{model.reloading.label}</span>
    </span>
    {tabs ? <ConsoleTabs tabs={tabs} handlers={handlers} /> : null}
  </>;
}

function MoreMenu({ stores, handlers }: { stores: Stores; handlers: StatusBarHandlers }) {
  const { model } = useStore(stores.bar);
  if (!model) return null;
  return <>
    {model.moreItems.map(entry => (
      <MenuItem key={entry.id} data-status-more={entry.id} aria-disabled={entry.disabled} data-tooltip={entry.tooltip} onClick={() => handlers.moreItem(entry.id)}>{entry.label}</MenuItem>
    ))}
    {model.items.filter(item => item.inMenu).map(item => (
      <MenuItem key={item.id} data-status-item={item.id} data-needed={String(item.needed)} aria-disabled={item.disabled} aria-label={item.ariaLabel} data-tooltip={item.tooltip} hidden={item.hidden}
        onClick={() => handlers.item(item.id)}>{item.label}</MenuItem>
    ))}
  </>;
}

export interface StatusBarView {
  publish(model: StatusBarModel): void;
  /** The console's tabs, drawn after the spacer; null removes them. */
  publishTabs(tabs: ConsoleTabView[] | null): void;
  /** The console adds the handlers for its tabs once it exists. */
  setHandlers(next: Partial<StatusBarHandlers>): void;
  dispose(): void;
}

/** Draws the bar into `bar` and the More menu's items into `menu`; both exist, with their classes, before this runs. */
export function drawStatusBar(bar: HTMLElement, menu: HTMLElement, handlers: StatusBarHandlers): StatusBarView {
  const stores: Stores = { bar: createStore<StatusBarModel>(), tabs: createStore<ConsoleTabView[]>() };
  const roots = [createRoot(bar), createRoot(menu)];
  flushSync(() => {
    roots[0].render(<Bar stores={stores} handlers={handlers} />);
    roots[1].render(<MoreMenu stores={stores} handlers={handlers} />);
  });
  return {
    publish: model => flushSync(() => stores.bar.publish(model)),
    publishTabs: tabs => flushSync(() => stores.tabs.publish(tabs)),
    setHandlers: next => { Object.assign(handlers, next); },
    dispose() { for (const root of roots) root.unmount(); },
  };
}
