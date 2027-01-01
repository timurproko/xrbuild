import { type ReactNode } from 'react';
import { Card, CardHeading, FoldingTabControls, Grid, Help, Icon, Section, Switch, packFields } from '../../../design-system/components/index.ts';
import { PropertyField, type Property } from '../../../design-system/composites/index.ts';
import { useFoldingTabs } from '../folding-tabs.ts';
import type { SettingsModel } from '../../../state/types.ts';
import type { AppControl, LibraryField } from '../../../state/types.ts';
import { AI_LOCAL_ONLY, AiSettings, useAiSettings } from './ai.tsx';
import { AI_SETTINGS_TARGET, aiSettingsHref } from '../../plugins/agents/storage-picker.ts';

/** An App setting as a property: the script that saves a text input finds it by data-app-setting-text, and a number is always required. */
const appProperty = (control: AppControl): Property => control.kind === 'text' ? { ...control, attributes: { 'data-app-setting-text': '' } } : control.kind === 'number' ? { ...control, required: true } : control;

type SectionFrame = { id: string; className: string; hidden: boolean; role?: 'tabpanel'; 'aria-labelledby'?: string; 'data-app-section': string };

interface AppSection { key: string; title: string; draw(frame: SectionFrame, first: boolean, headingAction?: ReactNode): ReactNode }

const APP_TITLE = 'App';

/** A library's fields in runs: the settings before its first sub-heading, then each sub-heading with the settings under it. */
function libraryGroups(fields: LibraryField[]) {
  const groups: Array<{ heading?: Extract<LibraryField, { kind: 'heading' }>; fields: Exclude<LibraryField, { kind: 'heading' }>[] }> = [];
  for (const field of fields) {
    if (field.kind === 'heading') groups.push({ heading: field, fields: [] });
    else { if (!groups.length) groups.push({ fields: [] }); groups[groups.length - 1].fields.push(field); }
  }
  return groups;
}

/** A library's ID in an element ID and a tab's key: anything but letters, digits, `_` and `-` becomes `-`. */
const libraryKey = (id: string) => `library-${id.replace(/[^\w-]/g, '-')}`;

/**
 * The App card, always present, under Runtime: the app's own settings, then each section its app.json
 * declares (such as Sound), the settings of each library it exposes (UI Kit's Theme) and its AI tab. Expanded, every section shows under its heading; folded, one shows and their tabs sit
 * on the header row, like Runtime's. Each setting keeps its own storage and live behaviour; none is a Run value. An app
 * with none of them says so.
 */
export function AppCard({ model, host }: { model: SettingsModel; host: HTMLElement }) {
  const { own, libraries } = model.app;
  const ai = useAiSettings(model.ai?.projectId, model.ai?.locked || model.ai?.agentsEnabled === false);
  const aiDisabled = ai.locked;
  const packagingWarning = model.ai?.packageable && model.ai.agentsEnabled !== false && ai.enabled && !ai.services.servicesAbsent ? ai.liveAnswer?.packagingWarning : null;
  const aiSwitch = ai.hasProviders ? <Switch bare name="ai-enabled" aria-label="AI" hint={aiDisabled ? undefined : ai.enabled ? 'Disable AI' : 'Enable AI'} keepHintOnClick checked={ai.enabled} disabled={aiDisabled}
    onChange={event => ai.setEnabled(event.currentTarget.checked)} /> : null;
  const configureHref = model.ai && model.ai.agentsEnabled !== false ? aiSettingsHref(ai.settings.storage ?? 'this-pc') : undefined;
  // Configure is the only link in the unconfigured state. Cached paint alone cannot show the header link on load.
  // The id is how a panel redraw, which makes the card again, gives keyboard focus back to the gear (settingsFocus).
  const aiActions = configureHref && ai.liveAnswer && ai.hasProviders && !ai.services.servicesAbsent ? <>{aiSwitch}
    <a className="ds-icon-button" id="app-ai-settings" aria-label="AI settings" data-ai-settings="" href={configureHref} target={AI_SETTINGS_TARGET}><Icon name="settings" /></a>
  </> : aiSwitch;
  const sections: AppSection[] = [];
  for (const [index, section] of own.entries()) sections.push({ key: section.key, title: index === 0 ? APP_TITLE : section.title, draw: (frame, first) => (
    <section key={section.key} {...frame} className={`${frame.className} app-own-settings`}>
      {!first ? <h3 className="ds-section-label">{index === 0 ? APP_TITLE : section.title}</h3> : null}
      <Grid className="settings-grid">{packFields(section.controls.map(control => ({
        key: control.kind === 'select' ? control.select.name : control.name, compact: control.kind === 'boolean' || control.kind === 'number', node: <PropertyField property={appProperty(control)} />,
      })))}</Grid>
    </section>
  ) });
  for (const library of libraries) sections.push({ key: libraryKey(library.id), title: library.title, draw: (frame, first) => (
    <section key={library.id} {...frame} data-settings-library={library.id}>
      {!first ? <h3 className="ds-section-label">{library.title}</h3> : null}
      {libraryGroups(library.fields).map((group, index) => {
        const grid = <Grid className="settings-grid">{group.fields.map(field => <PropertyField key={field.kind === 'select' ? field.select.name : field.name} property={field} />)}</Grid>;
        if (!group.heading) return <div key={`ungrouped-${index}`} className="settings-library-group">{grid}</div>;
        const id = `${libraryKey(library.id)}-${group.heading.name}`;
        return (
          <section key={group.heading.name} className={`ds-stack settings-subgroup settings-library-group${index > 0 ? ' ds-section-divider' : ''}`} aria-labelledby={id}>
            <h3 className="ds-section-label" id={id} data-settings-heading={group.heading.name}>{group.heading.label}</h3>
            {grid}
          </section>
        );
      })}
    </section>
  ) });
  if (model.ai) {
    const { projectId } = model.ai;
    sections.push({ key: 'ai', title: 'AI', draw: (frame, first, headingAction) => (
      <Section key="ai" {...frame} title={!first && frame.role !== 'tabpanel' ? 'AI' : undefined} headingClass="label" headingAction={headingAction}
        data-ai-section="" aria-busy={ai.busy || undefined}>
        <AiSettings projectId={projectId} state={ai} packagingWarning={packagingWarning} configureHref={configureHref} onRestart={model.actions.restartPanel} />
      </Section>
    ) });
  }

  const { collapsed: folded, ordered, active, select, toggle } = useFoldingTabs({
    tabKey: 'panel.applicationTab', collapsedKey: 'panel.applicationCollapsed', stripLabel: 'Application sections', stripClass: 'app-section-tabs',
    shown: sections.map(section => section.key), order: saved => Array.isArray(saved) ? saved.filter((key): key is string => typeof key === 'string') : [], host,
    animateHeights: model.actions.animateHeights,
  });
  const collapsed = folded && sections.length > 0;
  const shown = ordered.map(key => sections.find(section => section.key === key)!);
  const aiInCardHeading = collapsed ? active === 'ai' : shown[0]?.key === 'ai';
  return (
    <Card className="app-settings-card" data-settings-key="app" aria-labelledby="app-settings-title" collapsible collapsed={collapsed}>
      <CardHeading className="settings-owner-heading">
        <h2 id="app-settings-title" className={collapsed ? 'ds-visually-hidden' : undefined}>{shown[0]?.title ?? APP_TITLE}</h2>
        <FoldingTabControls label="Application sections" stripId="app-sections" className="app-section-tabs" idPrefix="app-tab-"
          tabs={shown.map(section => ({ key: section.key, label: section.title, panelId: `app-section-${section.key}`,
            ...(section.key === 'ai' && packagingWarning ? { dot: 'warning' as const, dotLabel: AI_LOCAL_ONLY } : {}) }))} selected={active} onSelect={select}
          collapseName="app" collapseLabel="application" collapsed={collapsed} onToggle={toggle}>
          {aiInCardHeading ? aiActions : null}
        </FoldingTabControls>
      </CardHeading>
      {shown.length ? (
        <div id="app-sections">
          {shown.map((section, index) => section.draw({
            id: `app-section-${section.key}`, 'data-app-section': section.key, hidden: collapsed && active !== section.key,
            className: `ds-stack settings-subgroup app-settings-group${index > 0 ? ' ds-section-divider' : ''}`,
            ...(collapsed ? { role: 'tabpanel' as const, 'aria-labelledby': `app-tab-${section.key}` } : {}),
          }, index === 0, !collapsed && index > 0 && section.key === 'ai' ? aiActions : null))}
        </div>
      ) : <Help as="p" className="settings-empty">No app settings.</Help>}
    </Card>
  );
}
