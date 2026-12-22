// The Plugins page: the installed plugins in the sidebar and the selected plugin's detail. apps/plugin-manager.js
// publishes what each shows, built from the plugin inventory; these components draw it. The page's controller keeps
// everything that changes state: saving, the enable switch's request and the source change.
import { Fragment, useLayoutEffect, useRef, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { pendingSwitch } from '../pending-switch.js';
import { managerName, managerType, pluginBuildProblem, pluginIssue, pluginOriginLabels, pluginSections, sortPlugins, type Plugin } from '../plugin-model.js';
import { Help, IconButton, SelectField, tip } from './blocks.tsx';
import { drawInto } from './draw.tsx';
import { panelStore } from './panel-store.ts';
import { OwnerHeading, PluginSettingsCard, UnsavedLabel, type PluginContext } from './plugin-settings.tsx';
import { SidebarEmpty, SidebarItem, SidebarList, SidebarRowContent, SidebarSection } from './sidebar-list.tsx';
import { useStore } from './store.ts';

export const Glyph = ({ symbol, detailed = false }: { symbol: string; detailed?: boolean }) => <span className="plugin-symbol" aria-hidden="true"><span className={`plugin-symbol-emoji plugin-symbol-tinted${detailed ? ' xrb-glyph-detail' : ''}`}>{symbol}</span></span>;

/** A plugin's icon: its own image, else its glyph, else the puzzle piece. */
export const PluginIcon = ({ plugin }: { plugin: Plugin }) => plugin.icon ? <img src={plugin.icon} alt="" /> : <Glyph symbol={plugin.glyph || '🧩'} />;

export type PluginListModel = { plugins: Plugin[]; selected: string | null; sort: 'name' | 'type'; onSelect(id: string): void; onSortMenu(button: HTMLButtonElement): void };
export type PluginSortMenuModel = { sort: 'name' | 'type' };
export type PluginDetailModel = {
  plugin: Plugin; ctx: PluginContext; hasSettings: boolean;
  actions: {
    openFolder(button: HTMLButtonElement): void;
    setEnabled(next: boolean): Promise<unknown>;
    reportError(error: unknown): void;
    changeSource(event: FormEvent<HTMLFormElement>): void;
    importSample(sample: { id: string }): void;
    submitConfig(event: FormEvent<HTMLFormElement>, form: HTMLFormElement): void;
  };
};

function PluginRow({ plugin, selected, onSelect }: { plugin: Plugin; selected: boolean; onSelect(id: string): void }) {
  const issue = pluginIssue(plugin), name = managerName(plugin);
  const pill = issue ? <span className="pill"><span className={`run-dot plugin-issue ${issue.tone}`} data-tooltip={issue.label} aria-label={issue.label} /></span> : null;
  return (
    <SidebarItem details className={`proj ${selected ? 'selected' : ''} ${plugin.enabled ? '' : 'plugin-disabled'}`} data-plugin={plugin.id} aria-current={selected} aria-label={plugin.enabled ? undefined : `${name}, disabled`} onClick={() => onSelect(plugin.id)}>
      <SidebarRowContent icon={<PluginIcon plugin={plugin} />} name={name} meta={managerType(plugin)} pill={pill} />
    </SidebarItem>
  );
}

function PluginList() {
  const { model } = useStore(panelStore.pluginList);
  if (!model) return null;
  const { plugins, selected, sort, onSelect, onSortMenu } = model;
  return <>
    <div className="xrb-workspace-sidebar-heading">
      <h2>Plugins</h2>
      <IconButton icon="more-vertical" id="plugin-sort" tooltip="Sort plugins" label="Sort plugins" aria-haspopup="menu" aria-expanded="false" aria-controls="plugin-sort-menu" onClick={(event: MouseEvent<HTMLButtonElement>) => onSortMenu(event.currentTarget)} />
    </div>
    <SidebarList>
      {plugins.length ? pluginSections(plugins).map(({ name, items }) => <SidebarSection key={name} heading={name}>
        {sortPlugins(items, sort).map(plugin => <PluginRow key={plugin.id} plugin={plugin} selected={plugin.id === selected} onSelect={onSelect} />)}
      </SidebarSection>) : <SidebarEmpty>No plugins installed yet.</SidebarEmpty>}
    </SidebarList>
  </>;
}

function SortMenu() {
  const { model } = useStore(panelStore.pluginSortMenu);
  if (!model) return null;
  return <>{(['name', 'type'] as const).map(sort => <button key={sort} type="button" role="menuitemradio" data-sort={sort} aria-checked={model.sort === sort}>Sort by {sort}</button>)}</>;
}

/** The enable switch moves and locks on click, the label follows the request, and the reloaded page shows the confirmed state. */
function EnableSwitch({ plugin, actions }: { plugin: Plugin; actions: PluginDetailModel['actions'] }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const element = input.current!;
    pendingSwitch(element, { label: element.parentElement!.querySelector('span'), labels: ['Disabled', 'Enabled'], onError: actions.reportError, commit: actions.setEnabled });
  }, []);
  return (
    <label className="xrb-switch plugin-toggle-action" {...tip('Disabled plugins remain installed, but cannot run or package apps. Stop running apps and jobs before changing this setting.')}>
      <input ref={input} type="checkbox" className="plugin-enable" role="switch" aria-label={`Enable ${managerName(plugin)}`} defaultChecked={plugin.enabled} disabled={plugin.selected === false} /><span>{plugin.enabled ? 'Enabled' : 'Disabled'}</span>
    </label>
  );
}

const sentenceCase = (text: string) => String(text).replace(/^./, c => c.toUpperCase()).replace(/[.]*$/, '.');

function Hero({ plugin, actions }: { plugin: Plugin; actions: PluginDetailModel['actions'] }) {
  const buildProblem = pluginBuildProblem(plugin);
  const version = plugin.version || plugin.providers.find((item: { version?: string }) => item.version)?.version;
  return (
    <div className="card hero plugin-hero-card">
      <div className="hero-top plugin-hero-top"><div className="plugin-hero-icon"><PluginIcon plugin={plugin} /></div>
        <div className="plugin-identity"><h3>{managerName(plugin)}</h3></div>
        <div className="plugin-hero-links">
          <IconButton icon="folder" id="open-plugin-folder" className="xrb-icon-button plugin-hero-folder" tooltip="Open plugin folder" label="Open plugin folder" onClick={(event: MouseEvent<HTMLButtonElement>) => actions.openFolder(event.currentTarget)} /></div>
        <div className="plugin-hero-actions">
          <EnableSwitch plugin={plugin} actions={actions} />
          <div className="plugin-roles">
            {plugin.built ? null : <span className="state rebuild" data-tooltip={buildProblem ? sentenceCase(buildProblem) : undefined}>not compiled</span>}
            {plugin.problem && !buildProblem ? <span className="state err" data-tooltip={sentenceCase(plugin.problem)}>{plugin.selected === false ? 'source not selected' : 'invalid'}</span> : null}
            {version ? <span className="state ok">{version}</span> : null}</div>
        </div>
      </div>
    </div>
  );
}

function PluginDetail() {
  const { model, epoch } = useStore(panelStore.pluginDetail);
  if (!model) return null;
  const { plugin, ctx, actions } = model;
  const samples: Array<{ id: string; name: string; description?: string }> = plugin.samples ?? [];
  const description = plugin.description || (plugin.packager ? `Builds packages for ${managerName(plugin)} apps.` : 'No description provided.');
  const settings: ReactNode = model.hasSettings && !plugin.problem
    ? <PluginSettingsCard plugin={plugin} ctx={ctx} onConfigSubmit={actions.submitConfig} heading={<OwnerHeading id={plugin.id} title="Settings"><UnsavedLabel plugin={plugin} /></OwnerHeading>} /> : null;
  return <Fragment key={epoch}>
    <Hero plugin={plugin} actions={actions} />
    {plugin.availableOrigins?.length > 1 || plugin.selected === false ? <form className="card" id="plugin-source-form" onSubmit={actions.changeSource}>
      <SelectField label="Plugin source" name="origin" value={plugin.selectedOrigin ?? (plugin.selected ? plugin.origin : '')} options={plugin.availableOrigins ?? []} labels={pluginOriginLabels} defaultLabel="Choose a source" raw />
      <Help as="p">Selects the whole plugin: services, settings, tools and native providers. Stop running apps and jobs first. Changed tool sources still require a panel restart.</Help>
      <button type="submit" className="action-button">Use selected source</button>
    </form> : null}
    <div className="card"><p className="plugin-description">{description}</p>
      {(plugin.warnings ?? []).map((warning: string) => <p key={warning} className="xrb-help" role="status"><span className="state warn">Warning</span> {warning}</p>)}</div>
    {settings}
    {samples.length ? <div className="card"><h2>Sample projects</h2><div className="plugin-sample-list">{samples.map(sample =>
      <div key={sample.id} className="plugin-sample"><div><h3>{sample.name}</h3>{sample.description ? <Help as="p">{sample.description}</Help> : null}</div>
        <button type="button" className="action-button" data-import-sample={sample.id} onClick={() => actions.importSample(sample)}>Import</button></div>)}</div></div> : null}
  </Fragment>;
}

type Hosts = { nav: HTMLElement; detail: HTMLElement; sortMenu: HTMLElement };

/** Draws the page's three views into their places in index.html; each host becomes React's until the returned function runs. */
export function mountPluginsPage({ nav, detail, sortMenu }: Hosts) {
  const hosts = [nav, detail, sortMenu];
  for (const host of hosts) host.setAttribute('data-react-root', '');
  const disposers = [drawInto(nav, <PluginList />), drawInto(detail, <PluginDetail />), drawInto(sortMenu, <SortMenu />)];
  return () => { disposers.forEach(dispose => dispose()); for (const host of hosts) host.removeAttribute('data-react-root'); };
}

export const showPluginList = (model: PluginListModel) => flushSync(() => panelStore.pluginList.publish(model));
export const showPluginSortMenu = (model: PluginSortMenuModel) => flushSync(() => panelStore.pluginSortMenu.publish(model));
/** `remount` rebuilds the detail's controls from the inventory, as a full redraw of the page does. */
export const showPluginDetail = (model: PluginDetailModel | null, remount = true) => flushSync(() => panelStore.pluginDetail.publish(model, { remount }));
