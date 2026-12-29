// The global Settings page: a filter sidebar (All, Apps, then each plugin with settings) and the settings of what the
// filter shows, with the Theme under Apps. features/plugins/plugin-manager.js publishes both views; saving stays with it.
import { Fragment, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Plugin } from '../../shared/models/plugin-model.ts';
import { Field, Glyph, Input, SelectField } from '../../design-system/components/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { panelStore } from '../../state/panel-store.ts';
import { PluginIcon } from '../plugins/plugins-page.tsx';
import { OwnerHeading, PluginSettingsSection } from '../plugins/plugin-settings.tsx';
import { SidebarItem, SidebarList, SidebarRowContent, SidebarSection } from '../../design-system/composites/sidebar-list.tsx';
import { useStore } from '../../state/store.ts';
import type { SettingsRow, SettingsFiltersModel, SettingsContentModel } from '../../state/models/settings-view-models.ts';
import type { PluginContext } from '../../state/models/plugin-view-models.ts';

function FilterRow({ row, selected, onSelect }: { row: SettingsRow; selected: boolean; onSelect(id: string): void }) {
  const icon = 'plugin' in row.icon ? <PluginIcon plugin={row.icon.plugin} /> : <Glyph symbol={row.icon.symbol} detailed={row.icon.detailed} />;
  return (
    <SidebarItem details className={`proj ${selected ? 'selected' : ''} ${row.enabled === false ? 'plugin-disabled' : ''}`} data-settings-filter={row.id} aria-current={selected} onClick={() => onSelect(row.id)}>
      <SidebarRowContent icon={icon} name={row.name} meta={row.meta} />
    </SidebarItem>
  );
}

function SettingsFilters() {
  const { model } = useStore(panelStore.settingsFilters);
  if (!model) return null;
  const { rows, selected, onSelect } = model;
  const row = (item: SettingsRow) => <FilterRow key={item.id} row={item} selected={item.id === selected} onSelect={onSelect} />;
  // Like the Plugins list: All on top, then Core (Apps and shipped plugins) and Custom sections.
  const section = (name: string, items: SettingsRow[]) => items.length ? <SidebarSection heading={name}>{items.map(row)}</SidebarSection> : null;
  const rest = rows.filter(item => item.id !== 'all');
  return <SidebarList>
    {rows.filter(item => item.id === 'all').map(row)}
    {section('Core', rest.filter(item => !item.custom))}
    {section('Custom', rest.filter(item => item.custom))}
  </SidebarList>;
}

const THEMES = ['system', 'light', 'dark'];

function AppsSection({ theme, appDataFolder }: { theme: string; appDataFolder: string }) {
  return (
    <section className="settings-owner-section" data-settings-module="control-panel">
      <div className="card">
        <OwnerHeading id="control-panel" title="Apps" />
        <form id="panel-appearance" className="settings-card-fields">
          <SelectField label="Theme" name="theme" value={theme} options={THEMES} raw labels={{ system: 'System', light: 'Light', dark: 'Dark' }} />
        </form>
        <form id="panel-app-data" className="settings-card-fields" onSubmit={event => event.preventDefault()}>
          <Field label="Shared data folder" hint={'Packaged apps keep their saved data in %LOCALAPPDATA%\\<this folder>\\<package ID>. Applies to the next build; blank is Apps.'}>
            <Input name="appDataFolder" defaultValue={appDataFolder} placeholder="Apps" maxLength={64} autoComplete="off" spellCheck={false} />
          </Field>
        </form>
      </div>
    </section>
  );
}

function SettingsContent() {
  const { model, epoch } = useStore(panelStore.settingsContent);
  if (!model) return null;
  const { filter, plugins, theme, appDataFolder, ctx, onConfigSubmit } = model;
  return <Fragment key={epoch}>
    {['all', 'control-panel'].includes(filter) ? <AppsSection theme={theme} appDataFolder={appDataFolder} /> : null}
    {plugins.map(plugin => <PluginSettingsSection key={plugin.id} plugin={plugin} ctx={ctx} onConfigSubmit={onConfigSubmit} />)}
  </Fragment>;
}

/** Draws the page's two views into their places in index.html; each host becomes React's until the returned function runs. */
export function mountSettingsPage({ nav, content }: { nav: HTMLElement; content: HTMLElement }) {
  for (const host of [nav, content]) host.setAttribute('data-react-root', '');
  const disposers = [drawInto(nav, <SettingsFilters />), drawInto(content, <SettingsContent />)];
  return () => { disposers.forEach(dispose => dispose()); for (const host of [nav, content]) host.removeAttribute('data-react-root'); };
}

export const showSettingsFilters = (model: SettingsFiltersModel) => flushSync(() => panelStore.settingsFilters.publish(model));
export const showSettingsContent = (model: SettingsContentModel) => flushSync(() => panelStore.settingsContent.publish(model, { remount: true }));
