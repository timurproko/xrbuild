// A plugin's settings as the Plugins page and the Settings page both show them: runtime and panel setting forms, the
// destinations a setting switches on, configuration forms with their Save buttons, and a publisher's sign-in. The page
// controller (features/plugins/plugin-manager.ts) saves; it reads these forms by their data attributes and by `form=` links.
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Badge, Disclosure, Help, Spinner, Switch, tip } from '../../design-system/components/index.ts';
import { PropertyField, type Property } from '../../design-system/composites/index.ts';
import { PublisherAccess } from './publisher-access.tsx';
import { usePluginAvailability } from './plugin-availability.ts';
import { AgentsSection, type SettingsHeadingBusy } from './agents/agents-section.tsx';
import { settingsSaving, SETTINGS_SAVING_DELAY_MS, usePluginUi } from './plugin-ui.ts';
import { isAgentsPlugin, managerName, runtimeSettingShown, type Plugin, type PluginSetting } from '../../shared/models/plugin-model.ts';
import { choiceProperty, configControlView, configForms, configGroupView, configUnsaved, isDestination, pluginProperty, sectionRuns } from './plugin-config-view.tsx';
import { publisherAccessExplains } from '../../shared/models/publisher-account.ts';
import type { PluginContext } from '../../state/models/plugin-view-models.ts';



/** The Not saved label of a plugin's configuration; it follows the typed drafts without a redraw. */
export function UnsavedLabel({ plugin }: { plugin: Plugin }) {
  usePluginUi();
  return <span className="ds-unsaved-label" data-settings-unsaved="" role="status" hidden={!configUnsaved(plugin)}>Not saved</span>;
}

/** The spinner at the right end of a settings heading while the plugin's change is being applied. */
export function SavingSpinner({ id, saving }: { id: string; saving?: SettingsHeadingBusy }) {
  usePluginUi();
  const [delayed, setDelayed] = useState(false);
  useEffect(() => {
    if (saving !== true) { setDelayed(false); return; }
    const timer = setTimeout(() => setDelayed(true), SETTINGS_SAVING_DELAY_MS);
    return () => clearTimeout(timer);
  }, [saving]);
  if (saving === 'refreshing') return <Spinner size="sm" accent label="Refreshing" className="settings-saving" />;
  return (saving === undefined ? settingsSaving.has(id) : saving && delayed) ? <Spinner size="sm" accent label="Saving" className="settings-saving" /> : null;
}

/** One setting's control: a switch, a dropdown, a shortcut field, a number or text field. */
export function SettingControl({ setting, value, disabled, form }: { setting: PluginSetting; value: any; disabled: boolean; form?: string }) {
  return <PropertyField property={pluginProperty(setting, value, disabled, form)} />;
}

function ChoiceControl({ plugin, setting, ctx, form }: { plugin: Plugin; setting: PluginSetting; ctx: PluginContext; form: string }) {
  return <PropertyField property={choiceProperty(plugin, setting, ctx, form)} />;
}

/** A configuration field belongs to its group's own form, so typing never triggers the instant runtime-settings save. */
function ConfigControl({ plugin, setting, formId, ctx }: { plugin: Plugin; setting: PluginSetting; formId: string; ctx: PluginContext }) {
  if (setting.type === 'choice') return <ChoiceControl plugin={plugin} setting={setting} ctx={ctx} form={formId} />;
  const { value, disabled } = configControlView(plugin, setting);
  return <SettingControl setting={setting} value={value} disabled={disabled} form={formId} />;
}

/** Fields, folded Advanced fields, problems, the inline error and Save for one configuration group. */
function ConfigBody({ plugin, group, problem = '', ctx }: { plugin: Plugin; group: string; problem?: string; ctx: PluginContext }) {
  const { formId, basic, advanced } = configGroupView(plugin, group);
  const controls = (list: PluginSetting[]) => <div className="settings-card-fields">{list.map(setting => <ConfigControl key={setting.key} plugin={plugin} setting={setting} formId={formId} ctx={ctx} />)}</div>;
  return (
    <>
      {plugin.configProblem ? <p className="errors" role="alert">{plugin.configProblem}</p> : null}
      {basic.length ? controls(basic) : null}
      {advanced.length ? <Disclosure summary="Advanced" className="settings-config-advanced">{controls(advanced)}</Disclosure> : null}
      {problem ? <Help as="p" className="settings-destination-problem">{problem}</Help> : null}
      <p className="errors" id={`${formId}-error`} data-config-error="" role="alert" hidden />
    </>
  );
}

/** One destination as a settings section: heading, description, status and switch; its configuration opens below while on. */
function DestinationRow({ plugin, setting, on, divided, ctx }: { plugin: Plugin; setting: PluginSetting; on: boolean; divided: boolean; ctx: PluginContext }) {
  const status = on ? plugin.destinationStatus?.[setting.key] : null;
  const chip = !status ? null : status.configured
    ? <Badge tone="ok">Ready</Badge>
    : <Badge tone="warn" {...tip(status.problem)}>Not configured</Badge>;
  return (
    <section className={`settings-destination${divided ? ' ds-section-divider' : ''}`} data-destination={setting.key}>
      <div className="settings-destination-head">
        <div className="settings-destination-title"><h2 className="settings-section">{setting.label}</h2>{setting.hint ? <Help>{setting.hint}</Help> : null}</div>
        {chip}
        <Switch name={setting.key} aria-label={setting.label} defaultChecked={on} disabled={!plugin.enabled} />
      </div>
      {on ? <div className="settings-destination-body">
        <PublisherAccess status={status} disabled={!plugin.enabled} busy={ctx.busy(status?.publisher)} />
        <ConfigBody plugin={plugin} group={setting.key} problem={status && !status.configured && !publisherAccessExplains(status) ? status.problem : ''} ctx={ctx} />
      </div> : null}
    </section>
  );
}

export function SettingsForm({ plugin, scope, fields, values, divided = false, ctx }: { plugin: Plugin; scope: 'settings' | 'panelSettings'; fields: PluginSetting[]; values: Record<string, unknown>; divided?: boolean; ctx: PluginContext }) {
  if (!fields.length) return null;
  const runs = sectionRuns(fields);
  let hasContent = false;
  const control = (field: PluginSetting, divider: boolean) => scope === 'settings' && isDestination(plugin, field)
    ? <DestinationRow plugin={plugin} setting={field} on={values[field.key] === true} divided={divider} ctx={ctx} />
    : <SettingControl setting={field} value={values[field.key]} disabled={!plugin.enabled} />;
  const controls: ReactNode[] = runs.map((run, index) => {
    // Unlabelled fields inherit their section from the manifest, even when its first field is hidden.
    const shown = scope === 'settings' ? run.fields.filter(field => runtimeSettingShown(field, values)) : run.fields;
    if (!shown.length) return null;
    const heading = run.section ? <h2 className={`settings-section${hasContent ? ' ds-section-divider' : ''}`}>{run.section}</h2> : null;
    const basic = shown.filter(field => !field.advanced).map(field => {
      const drawn = control(field, hasContent);
      hasContent = true;
      return <Fragment key={field.key}>{drawn}</Fragment>;
    });
    // A run's folded fields stay inside this form, so the page's instant save still reads and saves them while closed.
    const advanced = shown.filter(field => field.advanced);
    if (advanced.length) hasContent = true;
    const folded = advanced.length
      ? <Disclosure summary="Advanced" className="settings-advanced">
        <div className="settings-card-fields">{advanced.map(field => <Fragment key={field.key}>{control(field, false)}</Fragment>)}</div></Disclosure>
      : null;
    return <Fragment key={`${index}:${run.section ?? ''}`}>{heading}{basic}{folded}</Fragment>;
  });
  return <form className={`settings-card-fields${divided ? ' ds-section-divider' : ''}`} data-plugin-settings={plugin.id} data-settings-scope={scope}>{controls}</form>;
}

/** Configuration not tied to a runtime setting. */
function GeneralConfigBlock({ plugin, ctx, retainAccess }: { plugin: Plugin; ctx: PluginContext; retainAccess?: boolean }) {
  // A publisher without an enabling setting shows its account or prerequisite here, above the general fields.
  const status = plugin.enabled || retainAccess ? plugin.destinationStatus?.[''] : null, busy = ctx.busy(status?.publisher);
  const { hasFields } = configGroupView(plugin, '');
  const access = <PublisherAccess status={status} busy={busy} />;
  if (hasFields) return <div className="settings-config">{access}<ConfigBody plugin={plugin} group="" problem={status && !status.configured && !publisherAccessExplains(status) ? status.problem : ''} ctx={ctx} /></div>;
  return status?.publisher ? <div className="settings-config">{access}</div> : null;
}

/** One empty form per shown group; its fields and Save button attach through the `form` attribute. */
function ConfigForms({ plugin, onSubmit }: { plugin: Plugin; onSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  return <>{configForms(plugin).map(({ group, id }) => <form key={group} id={id} data-plugin-config={plugin.id} data-config-group={group} hidden onSubmit={event => onSubmit(event, event.currentTarget)} />)}</>;
}

/** The plugin's settings card; `heading` is the card's first row (title, labels and the saving spinner). */
export function PluginSettingsCard({ plugin, heading, ctx, paused, unavailable, titlesOnly, redraw = 0, onConfigSubmit }: { plugin: Plugin; heading(action?: ReactNode, tabs?: ReactNode, saving?: SettingsHeadingBusy): ReactNode; ctx: PluginContext; paused?: boolean; unavailable?: boolean; titlesOnly?: boolean; redraw?: number; onConfigSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  if (titlesOnly) return null;
  const runtime: PluginSetting[] = plugin.settings ?? [], panel: PluginSetting[] = plugin.panelSettings ?? [];
  const cardHeading = (action?: ReactNode, tabs?: ReactNode, saving?: SettingsHeadingBusy) => <>{heading(action, tabs, saving)}{plugin.settingsDescription ? <p className="ds-supporting-text">{plugin.settingsDescription}</p> : null}</>;
  const locked = !plugin.enabled || !!unavailable;
  const controls = locked && plugin.enabled ? { ...plugin, enabled: false } : plugin;
  const ai = isAgentsPlugin(plugin);
  // Each redraw of the page (a new `redraw`) rebuilds the forms from the inventory. The AI section stays mounted and reads
  // its state again, so a menu or key dialog a person has open in it stays open under their pointer.
  return (
    <div className={`card settings-plugin-card${locked ? ' settings-card-disabled' : ''}`} data-settings-owner={plugin.id} inert={paused || undefined}>
      {ai ? <AgentsSection owner={plugin.key} enabled={plugin.enabled} paused={paused} unavailable={unavailable} redraw={redraw} heading={cardHeading} /> : <Fragment key={redraw}>{cardHeading()}</Fragment>}
      <Fragment key={`${redraw}:${plugin.settingsFromSnapshot ? 'snapshot' : 'live'}`}><SettingsForm plugin={controls} scope="settings" fields={runtime} values={plugin.values ?? {}} ctx={ctx} />
      <SettingsForm plugin={controls} scope="panelSettings" fields={panel} values={plugin.panelValues ?? {}} divided={runtime.length > 0} ctx={ctx} />
      <GeneralConfigBlock plugin={controls} ctx={ctx} retainAccess={unavailable} />
      <ConfigForms plugin={controls} onSubmit={onConfigSubmit} /></Fragment>
    </div>
  );
}

export function OwnerHeading({ id, title, tabs, children, action, unavailable, saving }: { id: string; title: string; tabs?: ReactNode; children?: ReactNode; action?: ReactNode; unavailable?: boolean; saving?: SettingsHeadingBusy }) {
  return <div className="settings-owner-heading ds-card-heading" data-settings-heading={id}>
    {tabs ?? <h2>{title}</h2>}{children}
    {(!unavailable || saving !== undefined || action) ? <span className="ds-inline-icons ds-card-edge-actions" data-section-heading-action="">
      <span className="settings-saving-slot"><SavingSpinner id={id} saving={unavailable ? false : saving} /></span>
      {action}
    </span> : null}
  </div>;
}

/** The Settings page's section of one plugin: its name, the Not saved label, a saved or disabled chip, and the card. */
export function PluginSettingsSection({ plugin, ctx, redraw, onConfigSubmit }: { plugin: Plugin; ctx: PluginContext; redraw?: number; onConfigSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  const { paused, show, titlesOnly } = usePluginAvailability(plugin);
  const status = <Badge id={`plugin-settings-status-${plugin.id}`} tone={plugin.enabled ? 'ok' : 'none'} hidden={plugin.enabled}>{plugin.enabled ? '' : 'Disabled'}</Badge>;
  return (
    <section className="settings-owner-section" data-settings-module={plugin.id}>
      <PluginSettingsCard plugin={plugin} ctx={ctx} paused={paused} unavailable={show} titlesOnly={titlesOnly} redraw={redraw} onConfigSubmit={onConfigSubmit}
        heading={(action, tabs, saving) => <OwnerHeading id={plugin.id} title={managerName(plugin)} action={action} tabs={tabs} unavailable={show} saving={saving}><UnsavedLabel plugin={plugin} />{status}</OwnerHeading>} />
    </section>
  );
}

