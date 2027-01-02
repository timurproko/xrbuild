import type { ReactNode } from 'react';
import { Card, CardHeading, ColorSwatch, FoldingTabControls, Grid, Help, Icon, SecondaryTabs, Section, Switch, packFields } from '../../../design-system/components/index.ts';
import { PropertyField, type Property } from '../../../design-system/composites/index.ts';
import { useFoldingTabs } from '../folding-tabs.ts';
import { useStoredValue } from '../../../shared/storage.ts';
import { librarySubtabs, ownerDot, shownSubtab, subtabDot, type SubtabDot } from '../../../shared/models/app-subtabs.ts';
import type { SettingsModel } from '../../../state/types.ts';
import type { AppControl, LibraryField } from '../../../state/types.ts';
import { AI_LOCAL_ONLY, AiSettings, useAiSettings } from './ai.tsx';
import { AI_SETTINGS_TARGET, aiSettingsHref } from '../../plugins/agents/storage-picker.ts';
import { requiredSectionDot, requiredSubtabDot } from '../../../shared/models/required-items.ts';
import { useRequiredItems } from '../../apps/required-items.ts';
import { RequiredItemView } from './required-items.tsx';

/** An App setting as a property: the script that saves a text input finds it by data-app-setting-text, and a number is always required. */
const appProperty = (control: AppControl): Property => control.kind === 'text' ? { ...control, attributes: { 'data-app-setting-text': '' } } : control.kind === 'number' ? { ...control, required: true } : control;

type SectionFrame = { id: string; className: string; hidden: boolean; role?: 'tabpanel'; 'aria-labelledby'?: string; 'data-app-section': string };

interface AppSection { key: string; title: string; dot?: SubtabDot | null; draw(frame: SectionFrame, first: boolean, headingAction?: ReactNode): ReactNode }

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

/** A library field as a property: a dropdown's own colour (Theme's, for Accent) is a swatch right after it, with no label. */
function libraryProperty(field: Exclude<LibraryField, { kind: 'heading' }>): Property {
  if (field.kind !== 'select' || !field.color) return field;
  const { color } = field;
  return { ...field, select: { ...field.select, error: field.select.error ?? color.error,
    after: <ColorSwatch name={color.name} value={color.value} label={`Choose ${color.label.toLowerCase()}`} invalid={!!color.error} disabled={color.disabled} /> } };
}

/** A library's fields as drawn: the ungrouped ones, then each sub-heading over its settings with a line above all but the first. */
function LibraryGroups({ libraryId, fields }: { libraryId: string; fields: LibraryField[] }) {
  return <>{libraryGroups(fields).map((group, index) => {
    const grid = <Grid className="settings-grid">{packFields(group.fields.map(field => ({
      key: field.kind === 'select' ? field.select.name : field.name, compact: field.kind === 'boolean', node: <PropertyField property={libraryProperty(field)} />,
    })))}</Grid>;
    if (!group.heading) return <div key={`ungrouped-${index}`} className="settings-library-group">{grid}</div>;
    const id = `${libraryKey(libraryId)}-${group.heading.name}`;
    return (
      <section key={group.heading.name} className={`ds-stack settings-subgroup settings-library-group${index > 0 ? ' ds-section-divider' : ''}`} aria-labelledby={id}>
        <h3 className="ds-section-label" id={id} data-settings-heading={group.heading.name}>{group.heading.label}</h3>
        {grid}
      </section>
    );
  })}</>;
}

/**
 * A section's small tabs (the strip, then a panel per tab), keyed within the section `section`. Every panel stays drawn and
 * the unselected ones are hidden, so their fields save, take live changes, lock for the next start and return at Stop as
 * shown ones do. A person's pick is kept in this browser under `storageKey`; a kept tab that is gone shows the first,
 * and stays kept.
 */
function Subtabs({ label, section, storageKey, tabs }: { label: string; section: string; storageKey: string; tabs: Array<{ key: string; title: string; dot: SubtabDot | null; content: ReactNode }> }) {
  const [stored, store] = useStoredValue(storageKey);
  const shown = shownSubtab(tabs.map(tab => tab.key), stored);
  return <>
    <SecondaryTabs label={label} idPrefix={`app-subtab-${section}-`} selected={shown ?? ''} onSelect={store}
      tabs={tabs.map(tab => ({ key: tab.key, label: tab.title, panelId: `app-subpanel-${section}-${tab.key}`, ...(tab.dot ?? {}) }))} />
    {tabs.map(tab => (
      <div key={tab.key} id={`app-subpanel-${section}-${tab.key}`} role="tabpanel" aria-labelledby={`app-subtab-${section}-${tab.key}`}
        className="ds-stack settings-subgroup" data-app-subtab={tab.key} hidden={tab.key !== shown}>{tab.content}</div>
    ))}
  </>;
}

/** The app's own settings of one section or small tab, packed two or three to a row. */
const ownGrid = (controls: AppControl[]) => <Grid className="settings-grid">{packFields(controls.map(control => ({
  key: control.kind === 'select' ? control.select.name : control.name, compact: control.kind === 'boolean' || control.kind === 'number', node: <PropertyField property={appProperty(control)} />,
})))}</Grid>;

/**
 * The App card, always present, under Runtime: the app's own settings with its own library's (App), then each section its
 * app.json declares (such as Sound), the settings of each other app's library it uses under that app's name (UI Kit's Theme)
 * and its AI tab. Expanded, every section shows under its heading; folded, one shows and their tabs sit
 * on the header row, like Runtime's. Sections its app.json marks `subtab`, and a library's headings marked `subtab`, are
 * small tabs at the top of their section, under a library's settings that come before them, with a dot on the small tab
 * and on its section's tab for a setting that needs a look. What a library requires before the app runs (its voice models)
 * shows in the small tab the library names, and that small tab and its section's tab carry a dot while it is not ready.
 * Each setting keeps its own storage and live behaviour; none is a Run value. An app with none of them says so.
 */
export function AppCard({ model, host }: { model: SettingsModel; host: HTMLElement }) {
  const { own, libraries } = model.app;
  // Only an app whose libraries declare items asks the panel for their states.
  const required = useRequiredItems(libraries.some(library => library.required?.length) ? model.ownerId : null);
  const ai = useAiSettings(model.ai?.projectId, model.ai?.locked || model.ai?.agentsEnabled === false);
  const aiDisabled = ai.locked;
  const packagingWarning = model.ai?.packageable && model.ai.agentsEnabled !== false && ai.enabled && !ai.services.servicesAbsent ? ai.liveAnswer?.packagingWarning : null;
  const aiSwitch = ai.hasProviders ? <Switch name="ai-enabled" aria-label="AI" hint={aiDisabled ? undefined : ai.enabled ? 'Disable AI' : 'Enable AI'} keepHintOnClick checked={ai.enabled} disabled={aiDisabled}
    onChange={event => ai.setEnabled(event.currentTarget.checked)} /> : null;
  const configureHref = model.ai && model.ai.agentsEnabled !== false ? aiSettingsHref(ai.settings.storage ?? 'this-pc') : undefined;
  // Configure is the only link in the unconfigured state. Cached paint alone cannot show the header link on load.
  // The id is how a panel redraw, which makes the card again, gives keyboard focus back to the gear (settingsFocus).
  const aiActions = configureHref && ai.liveAnswer && ai.hasProviders && !ai.services.servicesAbsent ? <>{aiSwitch}
    <a className="ds-icon-button" id="app-ai-settings" aria-label="AI settings" data-ai-settings="" href={configureHref} target={AI_SETTINGS_TARGET}><Icon name="settings" /></a>
  </> : aiSwitch;
  // The app's own library (UI Kit's, in UI Kit) is its App settings: after its own settings, in the one App tab.
  const ownLibrary = libraries.find(library => library.own);
  const libraryDrawing = (library: typeof libraries[number], title: string) => {
    const key = libraryKey(library.id), { pinned, subtabs } = librarySubtabs(library.fields);
    const items = (subtab: string) => (library.required ?? []).filter(item => item.subtab === subtab).map(item => (
      <RequiredItemView key={item.id} projectId={model.ownerId} library={library.id} item={item}
        found={required?.find(found => found.library === library.id && found.id === item.id) ?? null} />
    ));
    return { dot: ownerDot(subtabs) ?? requiredSectionDot(required, library.id), content: <>
      <LibraryGroups libraryId={library.id} fields={pinned} />
      {subtabs.length ? <Subtabs label={`${title} settings`} section={key} storageKey={`panel.appSubtab.${library.id}`}
        tabs={subtabs.map(subtab => ({ key: subtab.key, title: subtab.title, dot: subtabDot(subtab.fields) ?? requiredSubtabDot(required, library.id, subtab.key),
          content: <><LibraryGroups libraryId={library.id} fields={subtab.fields} />{items(subtab.key)}</> }))} /> : null}
    </> };
  };
  const sections: AppSection[] = [];
  for (const [index, section] of own.entries()) {
    const title = index === 0 ? APP_TITLE : section.title;
    const subtabs = section.subtabs?.map(subtab => ({ key: subtab.key, title: subtab.title, fields: subtab.controls }));
    const merged = index === 0 && ownLibrary ? libraryDrawing(ownLibrary, title) : null;
    sections.push({ key: section.key, title, dot: (subtabs ? ownerDot(subtabs) : null) ?? merged?.dot, draw: (frame, first) => (
      <section key={section.key} {...frame} className={`${frame.className} app-own-settings`}>
        {!first ? <h3 className="ds-section-label">{title}</h3> : null}
        {subtabs ? <Subtabs label={`${title} settings`} section={section.key} storageKey="panel.appSubtab.own"
          tabs={subtabs.map(subtab => ({ key: subtab.key, title: subtab.title, dot: subtabDot(subtab.fields), content: ownGrid(subtab.fields) }))} /> : ownGrid(section.controls)}
        {merged ? <div className="ds-stack settings-subgroup" data-settings-library={ownLibrary!.id}>{merged.content}</div> : null}
      </section>
    ) });
  }
  for (const library of libraries) {
    if (library.own && own.length) continue;
    const key = libraryKey(library.id), title = library.own ? APP_TITLE : library.title, { dot, content } = libraryDrawing(library, title);
    sections.push({ key, title, dot, draw: (frame, first) => (
      <section key={library.id} {...frame} data-settings-library={library.id}>
        {!first ? <h3 className="ds-section-label">{title}</h3> : null}
        {content}
      </section>
    ) });
  }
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
          tabs={shown.map(section => ({ key: section.key, label: section.title, panelId: `app-section-${section.key}`, ...(section.dot ?? {}),
            ...(section.key === 'ai' && packagingWarning ? { dot: 'warning' as const, dotLabel: AI_LOCAL_ONLY } : {}), }))} selected={active} onSelect={select}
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
