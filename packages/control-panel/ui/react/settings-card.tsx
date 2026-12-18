// The app's lower Settings cards. app.js publishes what the card shows (settings-model.js builds it from the panel's
// state); this file draws them: the Settings card, with its heading (tabs, Run presets slot, chevron) and one panel per
// section the registry lists for the active Run platform, then the App card. Tabs, their saved drag order, status dots
// and collapse all follow the registry.
import { useLayoutEffect, useReducer, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { settingsOrder, settingsTabSelection } from '../run-model.js';
import { moveTab } from '../tab-reorder.js';
import { CollapseButton, Tabs, type TabModel } from './blocks.tsx';
import { registeredSections, sectionKeys, subscribeSections, type SectionEntry } from './registry.ts';
import { AppCard } from './sections/app.tsx';
import './sections/index.ts';
import { createStore, useStore } from './store.ts';
import type { Recovery, SettingsModel } from './types.ts';

export const settingsStore = createStore<SettingsModel>();

const TAB_KEY = 'panel.appSettingsTab', COLLAPSED_KEY = 'panel.appSettingsCollapsed';
const read = (key: string): string | null => { try { return localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string) => { try { localStorage.setItem(key, value); } catch { /* storage unavailable: this view only */ } };
const orderKey = () => `xrb.tabOrder.${location.pathname}|Settings sections`;

/** The saved order of the movable sections, read in today's terms (and saved so) whatever version saved it. */
function savedOrder(): string[] {
  let saved: unknown = null;
  try { saved = JSON.parse(read(orderKey()) ?? 'null'); } catch { /* unreadable: the default order */ }
  const order = settingsOrder(saved, sectionKeys());
  if (JSON.stringify(order) !== JSON.stringify(saved)) write(orderKey(), JSON.stringify(order));
  return order;
}

/** RUN became GENERAL; any other tab that is gone falls back to the first one. */
const migrated = (stored: string | null) => stored === 'run' ? 'general' : undefined;

function RunSettingsRecovery({ recovery }: { recovery: Recovery }) {
  const { replaced, kept, refreshError } = recovery;
  return (
    <>
      {replaced ? (
        <div className="run-settings-replaced xrb-stack" role="alert">
          <p className="field-error">{replaced.message}</p>
          <div><button type="button" className="small" data-run-settings-reset="" disabled={replaced.running} data-tooltip={replaced.running ? 'Stop the app to reset its Run settings' : undefined}>Reset Run settings</button></div>
        </div>
      ) : null}
      {kept.length ? (
        <div className="xrb-stack" data-run-settings-kept="" role="status">
          <p>Reset kept these files. Review each one:</p>
          <ul className="errors">{kept.map(({ document, reason }) => <li key={document}><code>{document}</code>: <span>{reason}</span></li>)}</ul>
          {refreshError ? <p className="field-error">{refreshError}</p> : null}
        </div>
      ) : null}
    </>
  );
}

function SettingsCard({ host }: { host: HTMLElement }) {
  const { model, epoch } = useStore(settingsStore);
  const registry = useSyncExternalStore(subscribeSections, registeredSections, registeredSections);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const anchor = useRef<HTMLSpanElement>(null), pane = useRef<HTMLDivElement>(null);
  const [attention, setAttention] = useState<Record<string, boolean>>({});

  const collapsed = read(COLLAPSED_KEY) === '1';
  let ordered: SectionEntry[] = [], tabs: TabModel[] = [], active: string | null = null, remember: string | null | undefined = null;
  if (model) {
    const shown = registry.filter(entry => entry.when(model.features, model));
    const order = savedOrder();
    const rank = (entry: SectionEntry) => { const at = order.indexOf(entry.key); return at < 0 ? order.length : at; };
    ordered = [...shown].sort((a, b) => rank(a) - rank(b));
    const stored = read(TAB_KEY), fallback = migrated(stored);
    const selection = settingsTabSelection(ordered.map(entry => entry.key), fallback ?? stored);
    active = selection.active;
    remember = selection.remember ?? (fallback && selection.active);
    tabs = ordered.map(entry => {
      return { key: entry.key, label: entry.title, panelId: `settings-section-${entry.key}`, dot: attention[entry.key] ? 'warning' : null, dotLabel: 'Needs attention' };
    });
  }

  useLayoutEffect(() => {
    if (remember) write(TAB_KEY, remember);
    if (!model) return;
  });
  // A section needs attention while it shows an error badge or a Prerequisite one, whoever draws the badge: the tab's dot follows it.
  useLayoutEffect(() => {
    const panel = pane.current;
    if (!panel) return;
    const read = () => {
      const next: Record<string, boolean> = {};
      for (const section of panel.querySelectorAll<HTMLElement>(':scope > [data-settings-section]')) {
        next[section.dataset.settingsSection!] = [...section.querySelectorAll('.state:not([hidden])')].some(badge => badge.classList.contains('err') || badge.textContent?.trim() === 'Prerequisite');
      }
      setAttention(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
    };
    read();
    const watch = new MutationObserver(read);
    watch.observe(panel, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['hidden', 'class'] });
    return () => watch.disconnect();
  }, [epoch, !!model]);
  // Dragging a tab (or Alt+Arrow) has moved it already and saved the order; the sections follow it.
  useLayoutEffect(() => {
    const moved = (event: Event) => { if ((event.target as Element).matches('.settings-section-tabs')) redraw(); };
    host.addEventListener('xrb-tabs-reordered', moved);
    return () => host.removeEventListener('xrb-tabs-reordered', moved);
  }, [host]);
  useLayoutEffect(() => {
    if (!model) return;
    const slot = model.presetsMenu ? model.actions.presetsSlot() : null;
    if (slot && anchor.current && anchor.current.nextSibling !== slot) anchor.current.after(slot);
    model.actions.syncRunPresets(slot);
    model.actions.afterRender(host);
  });

  if (!model) return null;
  const select = (key: string) => { write(TAB_KEY, key); redraw(); };
  const toggle = () => {
    write(COLLAPSED_KEY, collapsed ? '0' : '1');
    model.actions.animateHeights(() => flushSync(redraw));
  };
  const showCard = ordered.length > 0 || !!model.recovery;
  return (
    <form key={epoch} id="component-settings" className="xrb-card-stack" data-dropdown-scope={model.scope}>
      {showCard ? (
        <section className="card component-settings-card" aria-labelledby="component-settings-title" data-collapsible="" data-collapse-mode="tabs"
          data-settings-owner={model.ownerId} data-collapsed={ordered.length && collapsed ? '' : undefined}>
          <div className="settings-owner-heading xrb-card-heading" data-collapse-heading>
            <h2 id="component-settings-title" className={collapsed ? 'xrb-visually-hidden' : undefined}>Settings</h2>
            {ordered.length ? (
              <Tabs label="Settings sections" stripId="settings-sections" className="settings-section-tabs" idPrefix="settings-tab-" hidden={!collapsed}
                tabs={tabs} selected={active} onSelect={select} />
            ) : null}
            <span ref={anchor} hidden data-run-presets-anchor="" />
            {ordered.length ? <CollapseButton name="settings" controls="settings-sections" collapsed={collapsed} onToggle={toggle} label="settings" /> : null}
          </div>
          <div ref={pane} id="settings-sections" className="xrb-stack">
            {model.recovery ? <RunSettingsRecovery recovery={model.recovery} /> : null}
            {ordered.map((entry, index): ReactNode => {
              const props = { model, entry }, Heading = entry.Heading, Body = entry.Component, current = active === entry.key;
              return (
                <div key={entry.key} id={`settings-section-${entry.key}`} data-settings-key={entry.key} data-settings-section={entry.key} hidden={collapsed && !current}
                  className={`xrb-stack component-settings-group${entry.className ? ` ${entry.className}` : ''}${index > 0 ? ' xrb-section-divider' : ''}`}
                  role={collapsed ? 'tabpanel' : undefined} aria-labelledby={collapsed ? `settings-tab-${entry.key}` : undefined}>
                  {Heading ? <Heading {...props} /> : <h2>{entry.title}</h2>}
                  <Body {...props} />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      <AppCard model={model} />
    </form>
  );
}

let mounted: { host: HTMLElement; root: Root } | null = null;

/**
 * Shows the Settings cards in `host` (a React root) with `model`, drawn before this returns so
 * the code after it finds the finished DOM. `remount` marks a redraw from the panel's state: its controls are made again.
 */
export function showSettingsCard(host: HTMLElement, model: SettingsModel, { remount = true } = {}) {
  if (mounted?.host !== host) {
    mounted?.root.unmount();
    host.setAttribute('data-react-root', '');
    mounted = { host, root: createRoot(host) };
    flushSync(() => mounted!.root.render(<SettingsCard host={host} />));
  }
  flushSync(() => settingsStore.publish(model, { remount }));
}

/** The card is not shown for this view; its controls go. */
export function hideSettingsCard() {
  if (settingsStore.getSnapshot().model) flushSync(() => settingsStore.publish(null));
}
