// The app's lower settings cards. app.js publishes what the cards show, built from the panel's state by buildSettingsModel;
// this file draws them: the Runtime card, with its heading (tabs, Run presets slot, chevron) and one panel per
// section the registry lists for the active Run platform, then the Application card. Tabs, their saved drag order, status
// dots and collapse all follow the registry.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { settingsOrder } from '../run-model.js';
import { CollapseButton, Tabs, type TabModel } from './blocks.tsx';
import { useFoldingTabs } from './folding-tabs.ts';
import { registeredSections, sectionKeys, subscribeSections, type SectionEntry } from './registry.ts';
import { AppCard } from './sections/app.tsx';
import './sections/index.ts';
import { createStore, useStore } from './store.ts';
import type { Recovery, SettingsModel } from './types.ts';

export const settingsStore = createStore<SettingsModel>();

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

function revealRuntimeTabs(strip: HTMLElement): Animation | undefined {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const tabs = [...strip.querySelectorAll<HTMLElement>(':scope > [role="tab"]')];
  const [, next] = tabs, last = tabs.at(-1);
  if (!next || !last) return;
  const row = strip.getBoundingClientRect();
  if (!row.width) return;

  // The leading tab already supplied the expanded title, so keep its label visible during the reveal.
  const start = Math.max(row.left, next.getBoundingClientRect().left);
  // Stop the wipe just past the last tab's status dot, not at the end of the empty header space.
  const end = Math.min(row.right, last.getBoundingClientRect().right + 8);
  if (start >= end) return;
  const clip = (edge: number) => `inset(0 ${100 * (row.right - edge) / row.width}% 0 0)`;
  return strip.animate([{ clipPath: clip(start) }, { clipPath: clip(end) }],
    { duration: 180, easing: 'ease-out', fill: 'backwards' });
}

function SettingsCard({ host }: { host: HTMLElement }) {
  const { model, epoch } = useStore(settingsStore);
  const registry = useSyncExternalStore(subscribeSections, registeredSections, registeredSections);
  const anchor = useRef<HTMLSpanElement>(null), pane = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLDivElement>(null), tabReveal = useRef<Animation | undefined>(undefined);
  const [attention, setAttention] = useState<Record<string, boolean>>({});

  const shown = model ? registry.filter(entry => entry.when(model.features, model)) : [];
  // The keys keep the names the Runtime card had as Settings, so a choice made then still holds.
  const { collapsed, ordered: keys, active, select, toggle } = useFoldingTabs({
    tabKey: 'panel.appSettingsTab', collapsedKey: 'panel.appSettingsCollapsed', stripLabel: 'Settings sections', stripClass: 'settings-section-tabs',
    shown: shown.map(entry => entry.key), order: saved => settingsOrder(saved, sectionKeys()), renamed: migrated, host,
    animateHeights: render => model ? model.actions.animateHeights(render) : render(),
  });
  const ordered = keys.map(key => shown.find(entry => entry.key === key)!);
  const tabs: TabModel[] = ordered.map(entry => ({ key: entry.key, label: entry.title, panelId: `settings-section-${entry.key}`, dot: attention[entry.key] ? 'warning' : null, dotLabel: 'Needs attention' }));
  const toggleRuntime = () => {
    tabReveal.current?.cancel();
    toggle();
    const strip = !collapsed && heading.current?.querySelector<HTMLElement>('.settings-section-tabs');
    tabReveal.current = strip ? revealRuntimeTabs(strip) : undefined;
  };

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
  useLayoutEffect(() => {
    if (!model) return;
    const slot = model.presetsMenu ? model.actions.presetsSlot() : null;
    if (slot && anchor.current && anchor.current.nextSibling !== slot) anchor.current.after(slot);
    model.actions.syncRunPresets(slot);
    model.actions.afterRender(host);
  });

  if (!model) return null;
  const first = ordered[0];
  const HeaderAction = !collapsed ? first?.HeadingAction : undefined;
  const showCard = !!first || !!model.recovery;
  return (
    <form key={epoch} id="component-settings" className="xrb-card-stack" data-dropdown-scope={model.scope}>
      {showCard ? (
        <section className="card component-settings-card" aria-labelledby="component-settings-title" data-collapsible="" data-collapse-mode="tabs"
          data-settings-owner={model.ownerId} data-collapsed={ordered.length && collapsed ? '' : undefined}>
          <div ref={heading} className="settings-owner-heading xrb-card-heading" data-collapse-heading>
            <h2 id="component-settings-title" className={first && collapsed ? 'xrb-visually-hidden' : undefined}>{!collapsed ? first?.title ?? 'Runtime' : 'Runtime'}</h2>
            {ordered.length ? (
              <Tabs label="Settings sections" stripId="settings-sections" className="settings-section-tabs" idPrefix="settings-tab-" hidden={!collapsed}
                tabs={tabs} selected={active} onSelect={select} />
            ) : null}
            {first && HeaderAction ? <span className="xrb-inline-icons" data-section-heading-action=""><HeaderAction model={model} entry={first} /></span> : null}
            <span ref={anchor} hidden data-run-presets-anchor="" />
            {ordered.length ? <CollapseButton name="settings" controls="settings-sections" collapsed={collapsed} onToggle={toggleRuntime} label="runtime" /> : null}
          </div>
          <div ref={pane} id="settings-sections" className="xrb-stack">
            {model.recovery ? <RunSettingsRecovery recovery={model.recovery} /> : null}
            {ordered.map((entry, index): ReactNode => {
              const props = { model, entry }, Action = entry.HeadingAction, Body = entry.Component, current = active === entry.key;
              return (
                <div key={entry.key} id={`settings-section-${entry.key}`} data-settings-key={entry.key} data-settings-section={entry.key} hidden={collapsed && !current}
                  className={`xrb-stack component-settings-group${entry.className ? ` ${entry.className}` : ''}${index > 0 ? ' xrb-section-divider' : ''}`}
                  role={collapsed ? 'tabpanel' : undefined} aria-labelledby={collapsed ? `settings-tab-${entry.key}` : undefined}>
                  {collapsed || index > 0 ? (Action ? (
                    <div className="component-settings-heading">
                      {!collapsed ? <h2>{entry.title}</h2> : null}
                      <Action {...props} />
                    </div>
                  ) : !collapsed ? <h2>{entry.title}</h2> : null) : null}
                  <Body {...props} />
                </div>
              );
            })}
          </div>
        </section>
      ) : null}
      <AppCard model={model} host={host} />
    </form>
  );
}

let mounted: { host: HTMLElement; root: Root } | null = null;

/**
 * Shows the Runtime and Application cards in `host` (a React root) with `model`, drawn before this returns so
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
