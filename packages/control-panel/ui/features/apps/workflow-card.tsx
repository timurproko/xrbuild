// The app's workflow card: the Run, Publish and Build tabs with the platform field, Run options, package and publication
// fields, the surface's action, and the Builds and Live lists. app.js builds a plain model from the panel's state
// (buildWorkflowModel) and publishes it; this file draws it with the building blocks. The card stays mounted between
// redraws, so a focused field or the tools button keeps its focus; a redraw from the state (`remount`) makes the forms'
// controls again, so a value typed and not saved does not outlive it.
import { useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { resumeAnimations, transitionPanelHeight } from '../../design-system/design-system.js';
import { Badge, BusyMark, Button, Collapsible, Field, Flex, Help, Icon, IconButton, Item, ItemList, Notice, Segmented, SegmentedButton, Select, SelectField, Section, Stack, Tabs, Text, tip, Toggle as TogglePill, type TabModel } from '../../design-system/components/index.ts';
import { refreshCableConnection, setHeadsetConnection, useHeadset, useHeadsetToolsAvailable } from './headset-link.ts';
import { createRootMount } from '../../shared/mount.tsx';
import { useStoredFlag } from '../../shared/storage.ts';
import { useStore } from '../../state/store.ts';
import { panelStore } from '../../state/panel-store.ts';
import type {
  ActionRowModel, BuildFormModel, BuildRowModel, BuildsModel, LiveRowModel, NoticeModel, PlatformModel, PublicationModel,
  PublicationResultModel, Surface, TextFieldModel, ToggleModel, WorkflowActions, WorkflowModel,
} from '../../state/workflow-types.ts';

export const workflowStore = panelStore.workflow;
export const buildsStore = panelStore.builds;

const COLLAPSED = { builds: 'panel.buildsCollapsed', live: 'panel.liveCollapsed' } as const;

/**
 * A field's value is saved as it is edited, so a redraw in place shows the saved one again unless the field is being typed in.
 * defaultValue alone leaves a value that was set by hand untouched, and a value saved elsewhere (a finished Build saves the
 * next Package version) would show only once the form is made again.
 */
function useSavedValue(value: string | undefined) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const element = input.current;
    if (element && document.activeElement !== element && element.value !== (value ?? '')) element.value = value ?? '';
  }, [value]);
  return input;
}

function TextField({ label, name, value, className, id, disabled, readOnly, title, error, autoComplete }: TextFieldModel) {
  const input = useSavedValue(value);
  return (
    <Field label={label} error={error}>
      <input ref={input} name={name} id={id} className={className} defaultValue={value} aria-invalid={error ? true : undefined} disabled={disabled}
        readOnly={readOnly} aria-disabled={readOnly ? true : undefined} autoComplete={autoComplete} {...tip(title)} />
    </Field>
  );
}

function Toggle({ toggle, actions }: { toggle: ToggleModel; actions: WorkflowActions }) {
  const embed = toggle.id === 'act-embed';
  return (
    <TogglePill compact className={toggle.runParam ? 'dev-server-toggle' : undefined} busy={toggle.busy} tooltip={toggle.tooltip}
      id={toggle.id} data-run-param={toggle.runParam} defaultChecked={toggle.checked} disabled={toggle.disabled}
      onChange={embed ? ({ currentTarget: input }) => {
        const checked = input.checked;
        actions.embed(checked, () => { input.checked = !checked; });
      } : undefined}>{toggle.label}</TogglePill>
  );
}

const PACKAGE_MODE_LABELS = { embedded: 'Embedded', published: 'Published' };

function PackageModeSelect({ mode, actions }: { mode: NonNullable<WorkflowModel['packageMode']>; actions: WorkflowActions }) {
  const value = mode.embedded ? 'embedded' : 'published';
  return <Select pill fitOptions name="" attributes={{ id: 'package-mode-value' }} title="Include the built app or open its published address"
    buttonAttributes={{ id: 'act-embed', 'aria-label': `Package mode: ${PACKAGE_MODE_LABELS[value]}` }}
    value={value} options={Object.keys(PACKAGE_MODE_LABELS)} labels={PACKAGE_MODE_LABELS} busy={mode.busy} disabled={mode.busy}
    onChange={choice => actions.embed(choice === 'embedded')} />;
}

/** After the Headset tab: whether the Quest Run starts on is connected. Its name, or why it is not, shows on hover. */
function HeadsetStatus() {
  const { status, connection, cableRefreshing } = useHeadset();
  const quest = status?.quest;
  const retry = connection === 'cable' && !!status && !quest;
  const label = cableRefreshing || !status ? 'Refreshing' : quest?.asleep ? 'Asleep' : quest ? 'Connected' : 'Disconnected';
  return <Flex as="span" role="status" aria-live="polite" style={{ gap: 'var(--ds-space-chip)' }}>
    <Badge tone={quest?.asleep ? 'warn' : quest ? 'ok' : 'neutral'} data-headset-status="" data-connected={quest ? '' : undefined}
      action={retry ? { run: () => void refreshCableConnection(), busy: cableRefreshing } : undefined}
      aria-label={retry ? `${label}. Refresh USB connection` : undefined} {...tip(retry ? 'Refresh USB connection' : quest?.name ?? status?.reason ?? undefined)}>
      {label}{retry ? <Icon name="refresh" size="sm" /> : null}
    </Badge>
    {status?.quest && status.runtime ? <Badge tone={status.runtime.installed ? 'ok' : 'neutral'} data-headset-runtime=""
      {...tip(status.runtime.installed ? 'XR Build Dev installed on this Quest' : status.runtime.reason ?? 'XR Build Dev is not installed on this Quest')}>Runtime</Badge> : null}
  </Flex>;
}

const HEADSET_CONNECTION_LABELS = { cable: 'Cable', wifi: 'WiFi' };

/** A browser-local choice, before Dev server so it keeps its place at the row's end. */
function HeadsetConnectionSelect() {
  const { connection } = useHeadset();
  return (
    <Select pill fitOptions name="" attributes={{ id: 'act-wifi' }} title="How to reach the Quest"
      buttonAttributes={{ 'aria-label': `Quest connection: ${HEADSET_CONNECTION_LABELS[connection]}` }}
      value={connection} options={Object.keys(HEADSET_CONNECTION_LABELS)} labels={HEADSET_CONNECTION_LABELS}
      onChange={choice => { if (choice === 'wifi' || choice === 'cable') setHeadsetConnection(choice); }} />
  );
}

/**
 * Under the platform row: what to fix before any Quest can be found or used. A missing adb that Headset setup can install
 * here is a prerequisite with Install, as elsewhere in the panel; another problem is a warning. A Quest that is not plugged
 * in shows nothing.
 */
function HeadsetProblem({ actions }: { actions: WorkflowActions }) {
  const { status, installing, connection, cableRefreshNotice } = useHeadset();
  if (connection === 'cable' && cableRefreshNotice) return <Notice role="status" data-headset-problem="" message={cableRefreshNotice} />;
  if (!status?.problem || !status.reason) return null;
  return status.setup ? <HeadsetSetupNotice message={status.reason} installing={installing} onInstall={actions.installHeadsetTools} />
    : <Notice data-headset-problem="" message={status.reason} />;
}

/**
 * Under the Headset row when a Quest is connected: the optional development runtime. A current copy shows nothing; an outdated
 * copy, or one signed by another PC, offers Remove. Another PC's copy is named in one line of normal text.
 */
function HeadsetRuntimeOffer({ actions }: { actions: WorkflowActions }) {
  const { status, runtimeInstalling } = useHeadset();
  if (!status?.quest || !status.runtime) return null;
  const { installed, reason, outdated } = status.runtime;
  if (reason) return <Notice tone="info" data-headset-runtime-installed=""
    message="XR Build Dev from another PC is installed on this Quest."
    value={<Button size="sm" data-headset-runtime-remove="" onClick={actions.removeHeadsetRuntime}>Remove</Button>} />;
  if (installed) return outdated ? <Notice tone="info" data-headset-runtime-installed="" message="An older XR Build Dev is installed on this Quest."
    value={<Button size="sm" data-headset-runtime-remove="" onClick={actions.removeHeadsetRuntime}>Remove</Button>} /> : null;
  return <HeadsetSetupNotice tone="info" message="Optional: install the development runtime to skip pressing Enter."
    installing={runtimeInstalling} onInstall={actions.installHeadsetRuntime} />;
}

function HeadsetSetupNotice({ message, installing, onInstall, tone = 'warn' }:
  { message: string; installing: boolean; onInstall(): void; tone?: 'warn' | 'info' }) {
  return <Notice tone={tone} data-headset-problem={tone === 'warn' ? '' : undefined} data-headset-setup={tone === 'warn' ? '' : undefined}
    data-headset-runtime-offer={tone === 'info' ? '' : undefined} message={message}
    value={<Button size="sm" data-headset-install={tone === 'warn' ? '' : undefined} data-headset-runtime-install={tone === 'info' ? '' : undefined}
      aria-busy={installing || undefined} disabled={installing} onClick={onInstall}>Install</Button>} />;
}

function HeadsetLaunchNotice({ message, onRetry }: { message: string; onRetry(): void }) {
  const { model: dock } = useStore(panelStore.runDock);
  return <Notice tone="warn" role="alert" data-headset-launch-error="" message={<Text style={{ color: 'var(--ds-warning)' }}>{message}</Text>} value={
    <Button size="sm" disabled={!dock || dock.running || dock.disabled} onClick={onRetry}>Retry</Button>
  } />;
}

function PlatformField({ platform, actions, showHeadsetStatus }: { platform: PlatformModel; actions: WorkflowActions; showHeadsetStatus: boolean }) {
  const wire = useCallback((group: HTMLDivElement | null) => (group ? actions.wirePlatform(group) : undefined), [actions]);
  return (
    <div className="platform-switch ds-field-label">
      <span className="platform-title">Platform</span>
      <input type="hidden" name="platform-choice" value={platform.selected} readOnly />
      <div className="platform-line">
      <Segmented ref={wire} label="Platform" className="platform-options"
        onClick={event => {
          const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-choice]');
          if (button && !button.disabled && button.dataset.choice !== platform.selected) actions.choosePlatform(button.dataset.choice!);
        }}>
        {platform.options.map(({ value, label }) => {
          const unavailable = !!platform.warning && value === platform.selected;
          return (
            <SegmentedButton key={value} data-choice={value} draggable="true" selected={value === platform.selected}
              disabled={unavailable} data-tooltip={unavailable ? platform.warning! : undefined}>{label}</SegmentedButton>
          );
        })}
      </Segmented>
      {showHeadsetStatus ? <HeadsetStatus /> : null}
      </div>
    </div>
  );
}

function ActionRow({ action, actions }: { action: ActionRowModel; actions: WorkflowActions }) {
  const { guard, button, spinner } = action;
  const press = (event: { currentTarget: HTMLButtonElement }) => {
    const id = event.currentTarget.id;
    if (id === 'act-package') actions.build(event.currentTarget);
    else if (id === 'act-package-setup') actions.setup();
    else if (id === 'act-publish') actions.publish('publish');
    else if (id === 'act-update') actions.publish('update');
    else if (id === 'act-make-live') actions.activate();
  };
  const control = (
    <Button action id={button.id} aria-busy={button.busy ? true : undefined} disabled={button.disabled}
      aria-label={button.ariaLabel} data-tooltip={button.tooltip} onClick={press}>{button.label}</Button>
  );
  const after = spinner ? <BusyMark label={spinner} /> : null;
  if (!guard) return <>{control}{after}</>;
  const guardProps = { [guard.attribute]: '', 'data-tooltip': guard.tooltip, role: 'group', tabIndex: 0, 'aria-label': guard.ariaLabel };
  return guard.busyGroup
    ? <span className="ds-busy-group" {...guardProps}>{control}{after}</span>
    : <><span {...guardProps}>{control}</span>{after}</>;
}

function PublicationResult({ result }: { result: PublicationResultModel }) {
  return (
    <div className={`publication-result ${result.tone === 'warn' ? 'warn' : 'error'}`} role="status" {...(result.status ? { 'data-publication-status': '' } : {})}>
      <div className="publication-result-head"><span>{result.title}</span></div>
      <span className="publication-result-text">{result.message}</span>
      {result.configureHref ? <a className="publication-configure" href={result.configureHref}>Configure…</a> : null}
    </div>
  );
}

function PublicationFields({ publication }: { publication: PublicationModel }) {
  const versions = publication.versions;
  return (
    <Section className="publication-fields" aria-label="Publish">
      <div className="publication-config">
        <SelectField {...publication.publisher} />
        <TextField {...publication.slug} />
      </div>
      {versions ? (
        <div className="publication-version">
          {'select' in versions.live
            ? <SelectField {...versions.live.select} />
            : <label>Live version<input defaultValue={versions.live.text} readOnly aria-disabled="true" tabIndex={-1} className="publication-live" /></label>}
          <div className="version-field" aria-busy={versions.next.busy ? true : undefined}><TextField {...versions.next} /></div>
        </div>
      ) : null}
      {publication.result ? <PublicationResult result={publication.result} /> : null}
      {publication.historyError ? <Help error>{publication.historyError}</Help> : null}
    </Section>
  );
}

function BuildForm({ model, form, remount }: { model: WorkflowModel; form: BuildFormModel; remount: number }) {
  const { actions } = model;
  const wire = useCallback((element: HTMLElement | null) => (element ? actions.wireForm(element as HTMLFormElement) : undefined), [actions]);
  const pkg = form.package;
  const version = useSavedValue(pkg?.version.value);
  return (
    <Stack as="form" key={remount} ref={wire} id="build-settings" className={pkg ? 'has-package' : undefined}>
      {pkg ? (
        <>
          <div className="package-inline">
            {pkg.title.map(field => <TextField key={field.name} {...field} />)}
            <div className="version-field" aria-busy={pkg.version.busy ? true : undefined}>
              <label>Package version
                <input ref={version} className="version" id="act-version" name={pkg.version.name} defaultValue={pkg.version.value} aria-label="Package version"
                  autoComplete="off" aria-invalid={pkg.version.error ? true : undefined} />
                {pkg.version.error ? <Help error>{pkg.version.error}</Help> : null}
              </label>
            </div>
          </div>
          <div className="package-extra-fields">{pkg.extra.map(field => <TextField key={field.name} {...field} />)}</div>
          {pkg.details.errors.map(message => <span key={message} className="field-error">{message}</span>)}
        </>
      ) : null}
      {form.publication ? <PublicationFields publication={form.publication} /> : null}
      <span className="field-error">{model.settingsForm ? '' : model.generalError}</span>
    </Stack>
  );
}

/** A collapsible list section: its heading with the chevron, and the list the chevron folds. The fold is kept in this browser. */
function WorkflowCollapsible({ name, label, headingId, listId, className, hidden, heading, count, countId, actions, children }:
  { name: keyof typeof COLLAPSED; label: string; headingId: string; listId: string; className: string; hidden?: boolean; heading: ReactNode; count: ReactNode; countId?: string; actions: WorkflowActions; children: (collapsed: boolean) => ReactNode }) {
  const [collapsed, setCollapsed] = useStoredFlag(COLLAPSED[name]);
  return (
    <Collapsible name={name} label={label} headingId={headingId} bodyId={listId} className={className} hidden={hidden} collapsed={collapsed}
      onToggle={() => actions.animateHeights(() => flushSync(() => setCollapsed(!collapsed)))} heading={heading} count={count} countId={countId}>
      {children(collapsed)}
    </Collapsible>
  );
}

function BuildsSection({ actions }: { actions: WorkflowActions }) {
  const { model } = useStore(buildsStore);
  const list = useRef<HTMLDivElement>(null);
  // A row that just arrived or is leaving resumes its animation where it was, rather than restarting on a redraw.
  useLayoutEffect(() => { if (list.current) resumeAnimations(list.current); });
  const rows = model?.rows ?? [];
  return (
    <WorkflowCollapsible name="builds" label="builds" headingId="packages-title" listId="packages" className="package-history" hidden={rows.length === 0} actions={actions}
      heading="Builds" count={String(model?.count ?? 0)} countId="packages-count">
      {collapsed => (
        <ItemList ref={list} id="packages" hidden={collapsed}>
          {rows.map((row: BuildRowModel) => (
            <Item key={row.key} tone={row.tone} className={row.className} elapsed={row.animationElapsed} title={row.title} detail={row.detail}
              value={<IconButton icon="trash" tone="danger" label="Delete package" className="package-delete" data-file={row.file} data-folder={row.folder} {...tip('Delete package')}
                onClick={() => model!.onDelete(row)} />} />
          ))}
        </ItemList>
      )}
    </WorkflowCollapsible>
  );
}

function LiveSection({ rows, actions }: { rows: LiveRowModel[]; actions: WorkflowActions }) {
  return (
    <WorkflowCollapsible name="live" label="live" headingId="publication-live-title" listId="publication-live-list" className="package-history publication-live-section" actions={actions}
      heading="Live" count={rows.length}>
      {collapsed => (
        <ItemList id="publication-live-list" hidden={collapsed}>
          {rows.map(row => (
            <Item key={row.publisher} tone={row.tone} tooltip={row.tooltip} title={<>
              <a className="publication-live-link" href={row.url} target="_blank" rel="noopener" data-publisher={row.publisher} data-tooltip={row.linkTooltip}>{row.host}</a>
              {row.tail ? <span className="publication-live-tail"> · {row.tail}</span> : null}
            </>} value={<>
              <IconButton icon="trash" tone="danger" label={`Unpublish from ${row.label}`} tooltip="Unpublish" className="package-delete publication-live-unpublish" data-publisher={row.publisher}
                aria-busy={row.busy ? true : undefined} disabled={row.locked} onClick={() => actions.unpublish(row.publisher)} />
            </>} />
          ))}
        </ItemList>
      )}
    </WorkflowCollapsible>
  );
}

function WorkflowTabs({ model, tools }: { model: WorkflowModel; tools: ReactNode }) {
  const { actions, tabs, surface } = model;
  if (!tabs) return null;
  const present: Array<{ key: Surface; label: string; disabled: boolean }> = [
    { key: 'display', label: 'Run', disabled: tabs.display.disabled },
    ...(tabs.publish ? [{ key: 'publish' as const, label: 'Publish', disabled: false }] : []),
    { key: 'build', label: 'Build', disabled: tabs.build.disabled },
  ];
  const models: TabModel[] = present.map(tab => ({
    key: tab.key, label: tab.label, disabled: tab.disabled, selected: surface === tab.key,
    props: { 'data-surface': tab.key, 'data-view': tab.key, 'data-active': surface === tab.key ? '' : undefined },
  }));
  return (
    <Tabs label="Project workflow" stripId={`project-workflow-${model.projectId}`} className="project-workflow-tabs" tabs={models} selected={surface}
      onSelect={key => { const tab = present.find(entry => entry.key === key); if (tab && !tab.disabled && tab.key !== surface) actions.selectSurface(tab.key); }}
      stripProps={{ 'data-panel-height-managed': '' }}>
      <span className="spacer" /><div className="hero-actions ds-card-edge-actions">{tools}</div>
    </Tabs>
  );
}

function Notices({ notices }: { notices: NoticeModel }) {
  if (!notices.tags.length && !notices.errors.length) return null;
  return (
    <div className="project-notices">
      {notices.tags.length ? <div className="hero-tag">{notices.tags.map(tag => <Badge key={tag.text} tone="warn" {...tip(tag.title)}>{tag.text}</Badge>)}</div> : null}
      {notices.errors.length ? <ul className="errors">{notices.errors.map((error, index) => <li key={index}>{error.field ? `${error.field}: ` : ''}{error.message}</li>)}</ul> : null}
    </div>
  );
}

function WorkflowCard({ hostRoot }: { hostRoot: () => HTMLElement | null }) {
  const { model, epoch } = useStore(workflowStore);
  const heightFrom = model?.heightFrom ?? null;
  // The card eases from the height it had to the one this redraw gives it; a redraw without a request just lands.
  useLayoutEffect(() => {
    const content = hostRoot();
    if (!heightFrom || !content) return;
    const duration = transitionPanelHeight(content, () => {}, { selector: ':scope', beforeHeight: heightFrom.before });
    if (duration) model!.actions.animating(duration);
  }, [heightFrom]);
  const actions = model?.actions;
  const headset = model?.surface === 'display' && !!model.platform?.selected.startsWith('webxr:') && model.platform.selected !== 'webxr:';
  const showControls = useHeadsetToolsAvailable(headset);
  const wireRun = useCallback((element: HTMLElement | null) => (element && actions ? actions.wireForm(element as HTMLFormElement) : undefined), [actions]);
  if (!model || !actions) return null;
  const tools = (
    <IconButton icon="more-vertical" label="Project tools" tooltip="Project tools" id="project-tools" aria-haspopup="menu" aria-expanded="false"
      onClick={(event: { currentTarget: HTMLElement }) => actions.openTools(event.currentTarget)} />
  );
  if (!model.manifest) {
    return (
      <>
        <div className="card hero project-hero">
          <div className="project-hero-bare"><span className="spacer" /><div className="hero-actions">{tools}</div></div>
          <Notices notices={model.notices} />
        </div>
        <p className="empty">Fix the manifest file, then it reloads here.</p>
      </>
    );
  }
  const lockedByRun = model.lock === 'run';
  const publicationText = model.buildPublicationText;
  const publicationNotice = publicationText ? (
    <Notice data-package-publication-text="" message={publicationText} value={model.tabs?.publish ? (
      <Button size="sm" data-open-publish-tab="" {...tip('Open the Publish tab')} onClick={event => {
        const tab = event.currentTarget.closest('.project-hero')?.querySelector<HTMLButtonElement>('[data-surface="publish"]');
        tab?.focus({ preventScroll: true });
        tab?.click();
      }}>Publish</Button>
    ) : null} />
  ) : null;
  const body = (
    <>
      {model.settingsForm ? (
        <Flex as="form" direction="column" key={`settings-${epoch}`} ref={wireRun} id="settings" data-dropdown-scope={model.scope}>
          <Flex className="settings-toolbar">
            {model.platform ? <PlatformField platform={model.platform} actions={actions} showHeadsetStatus={headset && showControls} /> : null}
            {showControls && (model.toggles.length || headset || model.packageMode) ? (
              <div className="settings-tools"><span className="display-options">
                {headset ? <HeadsetConnectionSelect /> : null}
                {model.packageMode ? <PackageModeSelect mode={model.packageMode} actions={actions} /> : null}
                {model.toggles.map(toggle => <Toggle key={toggle.id} toggle={toggle} actions={actions} />)}
              </span></div>
            ) : null}
          </Flex>
          {headset ? <><HeadsetProblem actions={actions} /><HeadsetRuntimeOffer actions={actions} /></> : null}
          {headset && model.headsetLaunchError ? <HeadsetLaunchNotice message={model.headsetLaunchError} onRetry={actions.retryHeadsetRun} /> : null}
          {headset && model.headsetRuntimeMessage ? <Notice tone="info" data-headset-runtime-fallback="" message={model.headsetRuntimeMessage} /> : null}
          {headset && model.headsetModeMessage ? <Notice tone="info" data-headset-mode-fallback="" message={model.headsetModeMessage} /> : null}
          {publicationNotice}
          {publicationText ? null : <span className="field-error">{model.generalError}</span>}
        </Flex>
      ) : null}
      {model.build ? <BuildForm model={model} form={model.build} remount={epoch} /> : null}
      {model.action ? <div className="project-actions"><ActionRow action={model.action} actions={actions} /></div> : null}
      {model.showBuilds ? <BuildsSection actions={actions} /> : null}
      {model.live ? <LiveSection rows={model.live} actions={actions} /> : null}
    </>
  );
  const content = lockedByRun ? <fieldset className="ds-locked-group" disabled>{body}</fieldset> : body;
  return (
    <section className="card hero project-hero" data-project-id={model.projectId}>
      <WorkflowTabs model={model} tools={tools} />
      <Notices notices={model.notices} />
      <div className="project-surface-content" inert={lockedByRun} data-locked-by-run={lockedByRun ? '' : undefined} {...(lockedByRun ? tip('Stop the running app to publish or build') : {})}>{content}</div>
    </section>
  );
}

const mount = createRootMount();

/**
 * Shows the workflow card in `host` (a React root) with `model`, drawn before this returns so the code after it finds the
 * finished DOM. `remount` marks a redraw from the panel's state: the forms' controls are made again. `animateFrom` eases the
 * card's height from `animateFrom` (measured by the caller before it changed anything) to what this model gives it.
 */
export function showWorkflowCard(host: HTMLElement, model: WorkflowModel, { remount = false, animateFrom = null }: { remount?: boolean; animateFrom?: number | null } = {}) {
  const projectContent = () => host.closest<HTMLElement>('#project-content');
  mount.showOnce(host, <WorkflowCard hostRoot={projectContent} />);
  const next = animateFrom !== null ? { ...model, heightFrom: { before: animateFrom } } : model;
  flushSync(() => workflowStore.publish(next, { remount }));
}

/** The card is not shown for this view. */
export function hideWorkflowCard() {
  if (workflowStore.getSnapshot().model) flushSync(() => workflowStore.publish(null));
}

/** Shows the Builds list's rows; the card's Builds section reads them, so a list change redraws only that section. */
export function showBuilds(model: BuildsModel) { flushSync(() => buildsStore.publish(model)); }
