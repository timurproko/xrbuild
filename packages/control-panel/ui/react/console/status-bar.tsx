// The status bar along the bottom of every panel page: More, the maintenance chips, the "Reloading" label and, once the
// console exists, its Jobs, Logs and Debug tabs. status-bar.js and console.js decide what each part shows and publish it
// here; this file draws it with the ids, classes and data attributes the panel's tests and styles read.
import { useLayoutEffect, useRef } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createStore, useStore } from '../store.ts';
import { iconSvg } from '../../design-system.js';
import { applyTabOrder } from '../../tab-reorder.js';

export interface StatusItemView { id: string; label: string; inMenu: boolean; hidden: boolean; needed: boolean; disabled: boolean; tooltip: string; ariaLabel: string }
export interface MoreItemView { id: string; label: string; disabled: boolean; tooltip: string }
export interface StatusBarModel {
  moreExpanded: boolean;
  items: StatusItemView[];
  moreItems: MoreItemView[];
  reloading: { hidden: boolean; tooltip?: string; label: string };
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

function Tabs({ tabs, handlers }: { tabs: ConsoleTabView[]; handlers: StatusBarHandlers }) {
  const list = useRef<HTMLDivElement>(null);
  const ids = tabs.map(tab => tab.id).join(' ');
  // The saved order is applied to the DOM, as it always was; the keyed list keeps its own order, so React never moves a
  // tab the strip has put elsewhere.
  useLayoutEffect(() => { if (list.current) applyTabOrder(list.current); }, [ids]);
  return <>
    <span className="xrb-status-spacer" aria-hidden="true"></span>
    <div ref={list} className="xrb-console-tabs" role="tablist" aria-label="Console" data-xrb-tabs-order="console" data-xrb-tabs-order-shared="" data-xrb-keep-hidden-order="" data-react-enhance="">
      {tabs.map(tab => (
        <button key={tab.id} type="button" className="xrb-status-item xrb-console-item" id={`activity-${tab.id}-tab`} data-console-item={tab.id} data-tab={tab.id}
          role="tab" aria-controls={`activity-${tab.id}`} aria-selected={tab.selected} tabIndex={tab.current ? 0 : -1} aria-label={tab.ariaLabel} data-tooltip={tab.tooltip}
          onClick={() => handlers.tab(tab.id)} onKeyDown={event => handlers.tabKey(event.nativeEvent, event.currentTarget)}>
          <span>{tab.label}</span>
          {tab.id === 'jobs' ? <span className="xrb-console-count" hidden={!tab.busy}>{tab.busy ?? ''}</span> : null}
          {tab.id === 'log' ? <span className="xrb-console-alert" hidden={!tab.alert} aria-hidden="true"></span> : null}
        </button>
      ))}
    </div>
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
    <span className="xrb-status-item xrb-status-reloading" data-status-reloading="" role="status" hidden={model.reloading.hidden} data-tooltip={model.reloading.tooltip}>
      <span className="xrb-status-reloading-spinner" aria-hidden="true"></span><span>{model.reloading.label}</span>
    </span>
    {tabs ? <Tabs tabs={tabs} handlers={handlers} /> : null}
  </>;
}

function MoreMenu({ stores, handlers }: { stores: Stores; handlers: StatusBarHandlers }) {
  const { model } = useStore(stores.bar);
  if (!model) return null;
  return <>
    {model.moreItems.map(entry => (
      <button key={entry.id} type="button" role="menuitem" data-status-more={entry.id} aria-disabled={entry.disabled} data-tooltip={entry.tooltip} onClick={() => handlers.moreItem(entry.id)}>{entry.label}</button>
    ))}
    {model.items.filter(item => item.inMenu).map(item => (
      <button key={item.id} type="button" role="menuitem" data-status-item={item.id} data-needed={String(item.needed)} aria-disabled={item.disabled} aria-label={item.ariaLabel} data-tooltip={item.tooltip} hidden={item.hidden}
        onClick={() => handlers.item(item.id)}>{item.label}</button>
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
