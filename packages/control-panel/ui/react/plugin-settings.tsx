// A plugin's settings as the Plugins page and the Settings page both show them: runtime and panel setting forms, the
// destinations a setting switches on, configuration forms with their Save buttons, and a publisher's sign-in. The page
// controller (apps/plugin-manager.js) saves; it reads these forms by their data attributes and by `form=` links.
import { Fragment, type ReactNode } from 'react';
import { Badge, Help, Switch, tip } from './design-system/index.ts';
import { PropertyField, type Property } from './composites/index.ts';
import { PublisherAccess } from './publisher-access.tsx';
import { pluginConfigDrafts, settingsSaving, usePluginUi } from './plugin-ui.ts';
import { choiceDependencies, configControlValue, configDisabled, configFormId, configGroupFields, configIsDirty, configValue, managerName, shownConfigFields, type Plugin, type PluginSetting } from '../plugin-model.js';
import { publisherAccessExplains } from '../publisher-account.js';

/** Options a plugin lists for a `choice` field, as the controller has them loaded (or loading) for the current dependencies. */
export type ChoiceEntry = { loading: boolean; options: Array<{ value: string; label: string; detail?: string }>; problem: string };

/** What the components need beyond the plugin itself, read while drawing and never changed by it. */
export interface PluginContext {
  choice(plugin: Plugin, setting: PluginSetting): ChoiceEntry | undefined;
  /** The Install, Sign in or Sign out whose job is running for this publisher, if any. */
  busy(publisher: string | undefined): string | null;
}

/** The Not saved label of a plugin's configuration; it follows the typed drafts without a redraw. */
export function UnsavedLabel({ plugin }: { plugin: Plugin }) {
  usePluginUi();
  return <span className="xrb-unsaved-label" data-settings-unsaved="" role="status" hidden={!configIsDirty(plugin, pluginConfigDrafts.get(plugin.id))}>Not saved</span>;
}

/** The spinner at the right end of a settings heading while the plugin's change is being applied. */
export function SavingSpinner({ id }: { id: string }) {
  usePluginUi();
  return settingsSaving.has(id) ? <span className="xrb-spinner xrb-spinner-small xrb-spinner-accent settings-saving" role="status" aria-label="Saving" /> : null;
}

/** What a plugin declares for one setting, as the shared setting renderer draws it. `form` links the control to a configuration form. */
export function pluginProperty(setting: PluginSetting, value: any, disabled: boolean, form?: string): Property {
  const common = { label: setting.label, name: setting.key, hint: setting.hint, disabled, attributes: form ? { form } : undefined };
  if (setting.type === 'boolean') return { ...common, kind: 'boolean', checked: !!value };
  if (setting.type === 'select') {
    const options: string[] = setting.options.map((option: { value: string }) => option.value);
    const labels = Object.fromEntries(setting.options.map((option: { value: string; label: string }) => [option.value, option.label]));
    // What the last run actually used, right after the dropdown (the plugin reports it, e.g. the loaded library version).
    const after = setting.inUseText ? <span className="muted settings-in-use" data-setting-in-use="">{setting.inUseText}</span> : undefined;
    return { kind: 'select', select: { label: setting.label, hint: setting.hint, name: setting.key, value: value ?? '', options, labels, disabled, after, attributes: common.attributes } };
  }
  if (setting.type === 'number') return { ...common, kind: 'number', value: value ?? '', min: setting.min, max: setting.max, step: setting.step };
  return { ...common, kind: 'text', value: value ?? '', shortcut: setting.type === 'shortcut' };
}

/** One setting's control: a switch, a dropdown, a shortcut field, a number or text field. */
export function SettingControl({ setting, value, disabled, form }: { setting: PluginSetting; value: any; disabled: boolean; form?: string }) {
  return <PropertyField property={pluginProperty(setting, value, disabled, form)} />;
}

function ChoiceControl({ plugin, setting, draft, ctx, form }: { plugin: Plugin; setting: PluginSetting; draft?: Record<string, unknown>; ctx: PluginContext; form: string }) {
  const value = configValue(plugin, setting.key, draft), dependencies = choiceDependencies(plugin, setting, draft);
  const missing = (setting.dependsOn ?? []).map((key: string) => plugin.config.find((item: PluginSetting) => item.key === key)).filter((item: PluginSetting | undefined) => item && !dependencies[item.key]);
  const link = { form };
  if (missing.length) {
    return <PropertyField property={{ kind: 'select', select: { label: setting.label, name: setting.key, value: value ?? '', options: value ? [value] : [], raw: true, defaultLabel: 'None', disabled: true, attributes: link,
      hint: `Choose ${missing.map((item: PluginSetting) => item.label).join(' and ')} first.` } }} />;
  }
  const disabled = configDisabled(plugin), entry = ctx.choice(plugin, setting);
  const options = entry?.options ?? [], offered = options.some(option => option.value === value);
  // A saved value the plugin no longer offers stays selected and is flagged, never silently replaced.
  const stale = !!value && !entry?.loading && !offered;
  const values = [...options.map(option => option.value), ...(stale ? [value] : [])];
  const labels = Object.fromEntries([...options.map(option => [option.value, option.label]), ...(stale ? [[value, `${value} (not offered)`]] : [])]);
  const details = Object.fromEntries(options.filter(option => option.detail).map(option => [option.value, option.detail!]));
  const hint = entry?.problem || (stale ? 'This saved value is no longer offered. Choose another one.' : setting.hint);
  return <PropertyField property={{ kind: 'select', select: { label: setting.label, name: setting.key, value: value ?? '', options: values, labels, details, raw: true, defaultLabel: options.length ? 'Choose…' : 'None',
    disabled: disabled || !!entry?.loading || !values.length, busyLabel: entry?.loading ? 'Loading…' : null, hint,
    attributes: link, buttonAttributes: stale ? { 'aria-invalid': true, 'data-choice-stale': '' } : undefined } }} />;
}

/** A configuration field belongs to its group's own form, so typing never triggers the instant runtime-settings save. */
function ConfigControl({ plugin, setting, formId, ctx }: { plugin: Plugin; setting: PluginSetting; formId: string; ctx: PluginContext }) {
  const draft = pluginConfigDrafts.get(plugin.id);
  if (setting.type === 'choice') return <ChoiceControl plugin={plugin} setting={setting} draft={draft} ctx={ctx} form={formId} />;
  return <SettingControl setting={setting} value={configValue(plugin, setting.key, draft)} disabled={configDisabled(plugin)} form={formId} />;
}

/** Fields, folded Advanced fields, problems, the inline error and Save for one configuration group. */
function ConfigBody({ plugin, group, problem = '', ctx }: { plugin: Plugin; group: string; problem?: string; ctx: PluginContext }) {
  const fields = configGroupFields(plugin, group), formId = configFormId(plugin, group);
  const basic = fields.filter(setting => !setting.advanced), advanced = fields.filter(setting => setting.advanced);
  const controls = (list: PluginSetting[]) => <div className="settings-card-fields">{list.map(setting => <ConfigControl key={setting.key} plugin={plugin} setting={setting} formId={formId} ctx={ctx} />)}</div>;
  return (
    <>
      {plugin.configProblem ? <p className="errors" role="alert">{plugin.configProblem}</p> : null}
      {basic.length ? controls(basic) : null}
      {advanced.length ? <details className="xrb-disclosure settings-config-advanced"><summary>Advanced</summary>{controls(advanced)}</details> : null}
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
    <section className={`settings-destination${divided ? ' xrb-section-divider' : ''}`} data-destination={setting.key}>
      <div className="settings-destination-head">
        <div className="settings-destination-title"><h2 className="settings-section">{setting.label}</h2>{setting.hint ? <Help>{setting.hint}</Help> : null}</div>
        {chip}
        <Switch bare name={setting.key} aria-label={setting.label} defaultChecked={on} disabled={!plugin.enabled} />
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
  // Consecutive fields of one section form a run; a field without a section stays in the run before it.
  const runs: { section: string | null; fields: PluginSetting[] }[] = [];
  for (const field of fields) {
    const last = runs.at(-1);
    if (last && (!field.section || field.section === last.section)) last.fields.push(field);
    else runs.push({ section: field.section ?? null, fields: [field] });
  }
  let hasContent = false;
  const control = (field: PluginSetting, divider: boolean) => scope === 'settings' && configGroupFields(plugin, field.key).length
    ? <DestinationRow plugin={plugin} setting={field} on={values[field.key] === true} divided={divider} ctx={ctx} />
    : <SettingControl setting={field} value={values[field.key]} disabled={!plugin.enabled} />;
  const controls: ReactNode[] = runs.map((run, index) => {
    const heading = run.section ? <h2 className={`settings-section${hasContent ? ' xrb-section-divider' : ''}`}>{run.section}</h2> : null;
    const basic = run.fields.filter(field => !field.advanced).map(field => {
      const drawn = control(field, hasContent);
      hasContent = true;
      return <Fragment key={field.key}>{drawn}</Fragment>;
    });
    // A run's folded fields stay inside this form, so the page's instant save still reads and saves them while closed.
    const advanced = run.fields.filter(field => field.advanced);
    if (advanced.length) hasContent = true;
    const folded = advanced.length
      ? <details className="xrb-disclosure settings-advanced"><summary>Advanced</summary>
        <div className="settings-card-fields">{advanced.map(field => <Fragment key={field.key}>{control(field, false)}</Fragment>)}</div></details>
      : null;
    return <Fragment key={`${index}:${run.section ?? ''}`}>{heading}{basic}{folded}</Fragment>;
  });
  return <form className={`settings-card-fields${divided ? ' xrb-section-divider' : ''}`} data-plugin-settings={plugin.id} data-settings-scope={scope}>{controls}</form>;
}

/** Configuration not tied to a runtime setting. */
function GeneralConfigBlock({ plugin, ctx }: { plugin: Plugin; ctx: PluginContext }) {
  // A publisher without an enabling setting shows its account or prerequisite here, above the general fields.
  const status = plugin.enabled ? plugin.destinationStatus?.[''] : null, busy = ctx.busy(status?.publisher);
  const fields = configGroupFields(plugin, '');
  const access = <PublisherAccess status={status} busy={busy} />;
  if (fields.length) return <div className="settings-config">{access}<ConfigBody plugin={plugin} group="" problem={status && !status.configured && !publisherAccessExplains(status) ? status.problem : ''} ctx={ctx} /></div>;
  return status?.publisher ? <div className="settings-config">{access}</div> : null;
}

/** One empty form per shown group; its fields and Save button attach through the `form` attribute. */
function ConfigForms({ plugin, onSubmit }: { plugin: Plugin; onSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  const groups = [...new Set(shownConfigFields(plugin).map(setting => setting.shownWhen ?? ''))];
  return <>{groups.map(group => <form key={group} id={configFormId(plugin, group)} data-plugin-config={plugin.id} data-config-group={group} hidden onSubmit={event => onSubmit(event, event.currentTarget)} />)}</>;
}

/** The plugin's settings card; `heading` is the card's first row (title, labels and the saving spinner). */
export function PluginSettingsCard({ plugin, heading, ctx, onConfigSubmit }: { plugin: Plugin; heading: ReactNode; ctx: PluginContext; onConfigSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  const runtime: PluginSetting[] = plugin.settings ?? [], panel: PluginSetting[] = plugin.panelSettings ?? [];
  return (
    <div className={`card settings-plugin-card${plugin.enabled ? '' : ' settings-card-disabled'}`} data-settings-owner={plugin.id}>
      {heading}
      {plugin.settingsDescription ? <p className="xrb-supporting-text">{plugin.settingsDescription}</p> : null}
      <SettingsForm plugin={plugin} scope="settings" fields={runtime} values={plugin.values ?? {}} ctx={ctx} />
      <SettingsForm plugin={plugin} scope="panelSettings" fields={panel} values={plugin.panelValues ?? {}} divided={runtime.length > 0} ctx={ctx} />
      <GeneralConfigBlock plugin={plugin} ctx={ctx} />
      <ConfigForms plugin={plugin} onSubmit={onConfigSubmit} />
    </div>
  );
}

export function OwnerHeading({ id, title, children }: { id: string; title: string; children?: ReactNode }) {
  return <div className="settings-owner-heading xrb-card-heading" data-settings-heading={id}><h2>{title}</h2>{children}<SavingSpinner id={id} /></div>;
}

/** The Settings page's section of one plugin: its name, the Not saved label, a saved or disabled chip, and the card. */
export function PluginSettingsSection({ plugin, ctx, onConfigSubmit }: { plugin: Plugin; ctx: PluginContext; onConfigSubmit(event: React.FormEvent<HTMLFormElement>, form: HTMLFormElement): void }) {
  const status = <Badge id={`plugin-settings-status-${plugin.id}`} tone={plugin.enabled ? 'ok' : 'none'} hidden={plugin.enabled}>{plugin.enabled ? '' : 'disabled'}</Badge>;
  return (
    <section className="settings-owner-section" data-settings-module={plugin.id}>
      <PluginSettingsCard plugin={plugin} ctx={ctx} onConfigSubmit={onConfigSubmit}
        heading={<OwnerHeading id={plugin.id} title={managerName(plugin)}><UnsavedLabel plugin={plugin} />{status}</OwnerHeading>} />
    </section>
  );
}

