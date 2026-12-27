// The app's lower settings cards. app.js publishes what the cards show, built from the panel's state by buildSettingsModel;
// this file draws them: the Runtime card, with its heading (tabs, Run presets slot, chevron) and one panel per
// section the registry lists for the active Run platform, then the Application card. Tabs, their saved drag order, status
// dots and collapse all follow the registry.
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { settingsOrder } from '../../shared/models/run-model.js';
import { Card, CardHeading, FoldingTabControls, Stack, type TabModel } from '../../design-system/components/index.ts';
import { useFoldingTabs } from './folding-tabs.ts';
import { createRootMount } from '../../shared/mount.tsx';
import { registeredSections, sectionKeys, subscribeSections, type SectionEntry } from './registry.ts';
import { AppCard } from './sections/app.tsx';
import { AiDialog, type AiDialogRequest } from './ai-dialog.tsx';
import { refreshAppAi } from './sections/ai.tsx';
import './sections/index.ts';
import { useStore } from '../../state/store.ts';
import { panelStore } from '../../state/panel-store.ts';
import type { Recovery, SettingsModel } from '../../state/types.ts';

export const settingsStore = panelStore.settings;

/** RUN became GENERAL; any other tab that is gone falls back to the first one. */
const migrated = (stored: string | null) => stored === 'run' ? 'general' : undefined;

function RunSettingsRecovery({ recovery }: { recovery: Recovery }) {
  const { replaced, kept, refreshError } = recovery;
  return (
    <>
      {replaced ? (
        <Stack className="run-settings-replaced" role="alert">
          <p className="field-error">{replaced.message}</p>
          <div><button type="button" className="small" data-run-settings-reset="" disabled={replaced.running} data-tooltip={replaced.running ? 'Stop the app to reset its Run settings' : undefined}>Reset Run settings</button></div>
        </Stack>
      ) : null}
      {kept.length ? (
        <Stack data-run-settings-kept="" role="status">
          <p>Reset kept these files. Review each one:</p>
          <ul className="errors">{kept.map(({ document, reason }) => <li key={document}><code>{document}</code>: <span>{reason}</span></li>)}</ul>
          {refreshError ? <p className="field-error">{refreshError}</p> : null}
        </Stack>
      ) : null}
    </>
  );
}

function SettingsCard({ host }: { host: HTMLElement }) {
  const { model, epoch } = useStore(settingsStore);
  const registry = useSyncExternalStore(subscribeSections, registeredSections, registeredSections);
  const anchor = useRef<HTMLSpanElement>(null), pane = useRef<HTMLDivElement>(null);
  const [attention, setAttention] = useState<Record<string, boolean>>({});
  const [aiDialog, setAiDialog] = useState<AiDialogRequest | null>(null);
  const aiDialogVisible = !!aiDialog && model?.ai?.projectId === aiDialog.projectId && model.ai.agentsEnabled !== false;
  useLayoutEffect(() => { if (aiDialog && !aiDialogVisible) setAiDialog(null); }, [aiDialog, aiDialogVisible]);

  const shown = model ? registry.filter(entry => entry.when(model.features, model)) : [];
  // The keys keep the names the Runtime card had as Settings, so a choice made then still holds.
  const { collapsed, ordered: keys, active, select, toggle } = useFoldingTabs({
    tabKey: 'panel.appSettingsTab', collapsedKey: 'panel.appSettingsCollapsed', stripLabel: 'Settings sections', stripClass: 'settings-section-tabs',
    shown: shown.map(entry => entry.key), order: saved => settingsOrder(saved, sectionKeys()), renamed: migrated, host,
    animateHeights: render => model ? model.actions.animateHeights(render) : render(),
  });
  const ordered = keys.map(key => shown.find(entry => entry.key === key)!);
  const tabs: TabModel[] = ordered.map(entry => ({ key: entry.key, label: entry.tabLabel ?? entry.title, panelId: `settings-section-${entry.key}`, dot: attention[entry.key] ? 'warning' : null, dotLabel: 'Needs attention' }));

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
    // The presets menu is drawn by a script that renders with flushSync, which React refuses inside its own effect.
    queueMicrotask(() => model.actions.syncRunPresets(slot));
    model.actions.afterRender(host);
  });

  if (!model) return null;
  const first = ordered[0];
  const HeaderAction = !collapsed ? first?.HeadingAction : undefined;
  const showCard = !!first || !!model.recovery;
  return (<>
    <form key={epoch} id="component-settings" className="ds-card-stack" data-dropdown-scope={model.scope}>
      {showCard ? (
        <Card className="component-settings-card" aria-labelledby="component-settings-title" collapsible collapseMode="tabs"
          data-settings-owner={model.ownerId} collapsed={!!ordered.length && collapsed}>
          <CardHeading className="settings-owner-heading">
            <h2 id="component-settings-title" className={first && collapsed ? 'ds-visually-hidden' : undefined}>{!collapsed ? (first ? first.tabLabel ?? first.title : 'Runtime') : 'Runtime'}</h2>
            <FoldingTabControls label="Settings sections" stripId="settings-sections" className="settings-section-tabs" idPrefix="settings-tab-"
              tabs={tabs} selected={active} onSelect={select} collapseName="settings" collapseLabel="runtime" collapsed={collapsed} onToggle={toggle}>
              {first && HeaderAction ? <span className="ds-inline-icons" data-section-heading-action=""><HeaderAction model={model} entry={first} /></span> : null}
              <span ref={anchor} hidden data-run-presets-anchor="" />
            </FoldingTabControls>
          </CardHeading>
          <Stack ref={pane} id="settings-sections">
            {model.recovery ? <RunSettingsRecovery recovery={model.recovery} /> : null}
            {ordered.map((entry, index): ReactNode => {
              const props = { model, entry }, Action = entry.HeadingAction, Body = entry.Component, current = active === entry.key;
              return (
                <Stack key={entry.key} id={`settings-section-${entry.key}`} data-settings-key={entry.key} data-settings-section={entry.key} hidden={collapsed && !current}
                  className={`component-settings-group${entry.className ? ` ${entry.className}` : ''}${index > 0 ? ' ds-section-divider' : ''}`}
                  role={collapsed ? 'tabpanel' : undefined} aria-labelledby={collapsed ? `settings-tab-${entry.key}` : undefined}>
                  {collapsed || index > 0 ? (Action ? (
                    <div className="component-settings-heading">
                      {!collapsed ? <h2>{entry.tabLabel ?? entry.title}</h2> : null}
                      <Action {...props} />
                    </div>
                  ) : !collapsed ? <h2>{entry.tabLabel ?? entry.title}</h2> : null) : null}
                  <Body {...props} />
                </Stack>
              );
            })}
          </Stack>
        </Card>
      ) : null}
      <AppCard model={model} host={host} openAiSettings={setAiDialog} />
    </form>
    {aiDialogVisible && aiDialog ? <AiDialog request={aiDialog} host={host} onClose={() => { setAiDialog(null); refreshAppAi(aiDialog.projectId); }} /> : null}
  </>);
}

const mount = createRootMount();

/**
 * Shows the Runtime and Application cards in `host` (a React root) with `model`, drawn before this returns so
 * the code after it finds the finished DOM. `remount` marks a redraw from the panel's state: its controls are made again.
 */
export function showSettingsCard(host: HTMLElement, model: SettingsModel, { remount = true } = {}) {
  mount.showOnce(host, <SettingsCard host={host} />);
  flushSync(() => settingsStore.publish(model, { remount }));
}

/** The card is not shown for this view; its controls go. */
export function hideSettingsCard() {
  if (settingsStore.getSnapshot().model) flushSync(() => settingsStore.publish(null));
}
