// The Plugins page: the installed plugins in the sidebar and the selected plugin's detail. features/plugins/plugin-manager.ts
// publishes what each shows, built from the plugin inventory; these components draw it. The page's controller keeps
// everything that changes state: saving, the enable switch's request and the source change.
import { Fragment, useLayoutEffect, useRef, useState, type FormEvent, type MouseEvent, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { pendingSwitch } from './pending-switch.js';
import type { Plugin } from '../../shared/models/plugin-model.ts';
import { pluginDetailView, pluginHeroView, pluginRowView, pluginSectionsView } from './plugin-view.ts';
import { Badge, Glyph, Help, IconButton, SelectField, Switch, tip } from '../../design-system/components/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { OwnerHeading, PluginSettingsCard, UnsavedLabel } from './plugin-settings.tsx';
import { SidebarEmpty, SidebarItem, SidebarList, SidebarRowContent, SidebarSection, SidebarStatusDot } from '../../design-system/composites/sidebar-list.tsx';
import { useStore } from '../../state/store.ts';
import { MenuItem } from '../../design-system/composites/index.ts';
import type { PluginListModel, PluginSortMenuModel, PluginDetailModel } from '../../state/models/plugin-view-models.ts';
import type { PluginContext } from '../../state/models/plugin-view-models.ts';
import { usePluginAvailability } from './plugin-availability.ts';
import { pluginIconKind } from './plugin-icon-kind.ts';
import { pluginArtwork, PluginArtwork } from './plugin-artwork.tsx';

/** The same author's art or capability fallback on the sidebar, detail and Settings pages. */
export function PluginIcon({ plugin }: { plugin: Plugin }) {
  if (plugin.icon) return <img src={plugin.icon} alt="" />;
  const kind = pluginIconKind(plugin);
  if (kind && pluginArtwork[kind]) return <PluginArtwork kind={kind} />;
  return <Glyph symbol={plugin.glyph || (kind === 'hands' ? '👋' : '🧩')} detailed={plugin.glyphDetail === true} />;
}

function PluginRow({ plugin, selected, onSelect }: { plugin: Plugin; selected: boolean; onSelect(id: string): void }) {
  const { issue, name, type } = pluginRowView(plugin);
  const { show, reason } = usePluginAvailability(plugin);
  const pill = issue ? <SidebarStatusDot plugin phase={issue.tone} label={issue.label} />
    : show ? <SidebarStatusDot plugin phase="warn" label={`Unavailable. ${reason}`} /> : null;
  return (
    <SidebarItem details className={`proj ${selected ? 'selected' : ''} ${plugin.enabled ? '' : 'plugin-disabled'}`} data-plugin={plugin.id} aria-current={selected}
      aria-label={show ? `${name}, ${type}, Unavailable. ${reason}` : plugin.enabled ? undefined : `${name}, disabled`} onClick={() => onSelect(plugin.id)}>
      <SidebarRowContent icon={<PluginIcon plugin={plugin} />} name={name} meta={type} pill={pill} />
    </SidebarItem>
  );
}

function PluginList() {
  const { model } = useStore(panelStore.pluginList);
  if (!model) return null;
  const sections = pluginSectionsView(model.plugins, model.sort);
  const { selected, onSelect, onSortMenu } = model;
  return <>
    <div className="ds-workspace-sidebar-heading">
      <h2>Plugins</h2>
      <IconButton icon="more-vertical" id="plugin-sort" tooltip="Sort plugins" label="Sort plugins" aria-haspopup="menu" aria-expanded="false" aria-controls="plugin-sort-menu" onClick={(event: MouseEvent<HTMLButtonElement>) => onSortMenu(event.currentTarget)} />
    </div>
    <SidebarList>
      {sections.length ? sections.map(({ name, items }) => <SidebarSection key={name} heading={name}>
        {items.map(plugin => <PluginRow key={plugin.id} plugin={plugin} selected={plugin.id === selected} onSelect={onSelect} />)}
      </SidebarSection>) : <SidebarEmpty>No plugins installed yet.</SidebarEmpty>}
    </SidebarList>
  </>;
}

function SortMenu() {
  const { model } = useStore(panelStore.pluginSortMenu);
  if (!model) return null;
  return <>{(['name', 'type'] as const).map(sort => <MenuItem key={sort} data-sort={sort} checked={model.sort === sort}>Sort by {sort}</MenuItem>)}</>;
}

/** The enable switch moves and locks on click, the label follows the request, and the reloaded page shows the confirmed state. */
function EnableSwitch({ plugin, actions }: { plugin: Plugin; actions: PluginDetailModel['actions'] }) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const element = input.current!;
    pendingSwitch(element, { label: element.parentElement!.querySelector('span'), labels: ['Disabled', 'Enabled'], onError: actions.reportError, commit: actions.setEnabled });
  }, []);
  return (
    <Switch bare ref={input} wrapperClassName="plugin-toggle-action" hint="Disabled plugins remain installed, but cannot run or package apps. Stop running apps and jobs before changing this setting."
      className="plugin-enable" aria-label={`Enable ${pluginRowView(plugin).name}`} defaultChecked={plugin.enabled} disabled={plugin.selected === false}><span className="ds-switch-state">{plugin.enabled ? 'Enabled' : 'Disabled'}</span></Switch>
  );
}

const sentenceCase = (text: string) => String(text).replace(/^./, c => c.toUpperCase()).replace(/[.]*$/, '.');

function Hero({ plugin, actions, availability }: { plugin: Plugin; actions: PluginDetailModel['actions']; availability: ReturnType<typeof usePluginAvailability> }) {
  const { name, buildProblem, version } = pluginHeroView(plugin);
  return (
    <div className="card hero plugin-hero-card">
      <div className="hero-top plugin-hero-top"><div className="plugin-hero-icon"><PluginIcon plugin={plugin} /></div>
        <div className="plugin-identity"><h3>{name}</h3></div>
        <div className="plugin-hero-links ds-card-edge-actions">
          <IconButton icon="folder" id="open-plugin-folder" className="plugin-hero-folder" tooltip="Open plugin folder" label="Open plugin folder" onClick={(event: MouseEvent<HTMLButtonElement>) => actions.openFolder(event.currentTarget)} /></div>
        <div className="plugin-hero-actions">
          <EnableSwitch plugin={plugin} actions={actions} />
          <div className="plugin-roles">
            {plugin.built ? null : <Badge tone="rebuild" data-tooltip={buildProblem ? sentenceCase(buildProblem) : undefined}>Not compiled</Badge>}
            {plugin.problem && !buildProblem ? <Badge tone="err" data-tooltip={sentenceCase(plugin.problem)}>{plugin.selected === false ? 'Source not selected' : 'Invalid'}</Badge> : null}
            {availability.canBeUnavailable ? <Badge tone="warn" variant="soft" data-plugin-unavailable="" aria-hidden={!availability.show || undefined}
              {...tip(availability.show ? availability.reason : undefined)}>Unavailable</Badge> : null}
            {version ? <Badge tone="ok">{version}</Badge> : null}</div>
        </div>
      </div>
    </div>
  );
}

export function PluginContent({ paused, unavailable, children }: { paused: boolean; unavailable: boolean; children?: ReactNode }) {
  return <div className="ds-plugin-content" inert={paused || undefined} data-plugin-content={unavailable ? 'unavailable' : paused ? 'paused' : 'ready'}>{children}</div>;
}

function PluginDetail() {
  const { model, epoch } = useStore(panelStore.pluginDetail);
  return model ? <SelectedPlugin key={model.plugin.id} model={model} redraw={epoch} /> : null;
}

/** A source choice is a draft until Use selected source is pressed. */
function PluginSourceForm({ saved, options, labels, submit }: { saved: string; options: string[]; labels: Record<string, string>; submit: PluginDetailModel['actions']['changeSource'] }) {
  const [origin, choose] = useState(saved);
  return <form className="card" id="plugin-source-form" onSubmit={submit}>
    <SelectField label="Plugin source" name="origin" value={origin} options={options} labels={labels} defaultLabel="Choose a source" raw controlled onChange={choose} />
    <Help as="p">Selects the whole plugin: services, settings, tools and native providers. Stop running apps and jobs first. Changed tool sources still require a panel restart.</Help>
    <button type="submit" className="action-button">Use selected source</button>
  </form>;
}

function SelectedPlugin({ model, redraw }: { model: PluginDetailModel; redraw: number }) {
  const { plugin, ctx, actions } = model;
  const availability = usePluginAvailability(plugin);
  const { paused, show, titlesOnly } = availability;
  const samples: Array<{ id: string; name: string; description?: string }> = plugin.samples ?? [];
  const { description, originLabels } = pluginDetailView(plugin);
  const settings: ReactNode = model.hasSettings && !plugin.problem
    ? <PluginSettingsCard plugin={plugin} ctx={ctx} paused={paused} unavailable={show} titlesOnly={titlesOnly} redraw={redraw} onConfigSubmit={actions.submitConfig} heading={(action, tabs, saving) => <OwnerHeading id={plugin.id} title="Settings" action={action} tabs={tabs} unavailable={show} saving={saving}>{titlesOnly ? null : <UnsavedLabel plugin={plugin} />}</OwnerHeading>} /> : null;
  const savedOrigin = plugin.selectedOrigin ?? (plugin.selected ? plugin.origin : ''), origins = plugin.availableOrigins ?? [];
  return <>
    <Hero key={redraw} plugin={plugin} actions={actions} availability={availability} />
    {origins.length > 1 || plugin.selected === false ? <PluginContent paused={paused} unavailable={show}>
      {titlesOnly ? <div className="card"><h2>Plugin source</h2></div> : <PluginSourceForm key={JSON.stringify([savedOrigin, origins])} saved={savedOrigin} options={origins} labels={originLabels} submit={actions.changeSource} />}
    </PluginContent> : null}
    <div className="card" key={`description:${redraw}`}><p className="plugin-description">{description}</p>
      {(plugin.warnings ?? []).map((warning: string) => <p key={warning} className="ds-help" role="status"><Badge tone="warn">Warning</Badge> {warning}</p>)}</div>
    <PluginContent paused={paused} unavailable={show}>
      {settings}
      <Fragment key={redraw}>{samples.length ? <div className="card"><h2>Sample projects</h2>{titlesOnly ? null : <div className="plugin-sample-list">{samples.map(sample =>
        <div key={sample.id} className="plugin-sample"><div><h3>{sample.name}</h3>{sample.description ? <Help as="p">{sample.description}</Help> : null}</div>
          <button type="button" className="action-button" data-import-sample={sample.id} onClick={() => actions.importSample(sample)}>Import</button></div>)}</div>}</div> : null}</Fragment>
    </PluginContent>
  </>;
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
