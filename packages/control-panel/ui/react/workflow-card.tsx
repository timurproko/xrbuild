// The app's workflow card: the Run, Publish and Build tabs with the platform field, Run options, package and publication
// fields, the surface's action, and the Builds and Live lists. app.js builds a plain model from the panel's state
// (buildWorkflowModel) and publishes it; this file draws it with the building blocks. The card stays mounted between
// redraws, so a focused field or the tools button keeps its focus; a redraw from the state (`remount`) makes the forms'
// controls again, so a value typed and not saved does not outlive it.
import { useCallback, useLayoutEffect, useReducer, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { resumeAnimations, transitionPanelHeight } from '../design-system.js';
import { CollapseButton, Field, Help, IconButton, SelectField, tip } from './blocks.tsx';
import { useStore } from './store.ts';
import { panelStore } from './panel-store.ts';
import type {
  ActionRowModel, BuildFormModel, BuildRowModel, BuildsModel, LiveRowModel, NoticeModel, PlatformModel, PublicationModel,
  PublicationResultModel, Surface, TextFieldModel, ToggleModel, WorkflowActions, WorkflowModel,
} from './workflow-types.ts';

export const workflowStore = panelStore.workflow;
export const buildsStore = panelStore.builds;

const COLLAPSED = { builds: 'panel.buildsCollapsed', live: 'panel.liveCollapsed' } as const;
const readCollapsed = (name: keyof typeof COLLAPSED) => { try { return localStorage.getItem(COLLAPSED[name]) === '1'; } catch { return false; } };
const writeCollapsed = (name: keyof typeof COLLAPSED, collapsed: boolean) => { try { localStorage.setItem(COLLAPSED[name], collapsed ? '1' : '0'); } catch { /* storage unavailable: this view only */ } };

/** The saved order of the workflow tabs, as tab-reorder.js keeps it for this strip (the surfaces' names). */
function savedTabOrder(): string[] | null {
  try {
    const value = JSON.parse(localStorage.getItem(`xrb.tabOrder.${location.pathname}|Project workflow`) ?? 'null');
    return Array.isArray(value) ? value : null;
  } catch { return null; }
}

function BusyAfter({ label }: { label: string }) {
  return <span className="xrb-busy-after" role="status"><span className="xrb-spinner xrb-spinner-small" aria-hidden="true" /><span className="xrb-visually-hidden">{label}</span></span>;
}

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

/** A group of Run options beside the platform field: a compact pill per switch (Dev server) and Build's Embedded. */
function Toggle({ toggle, actions }: { toggle: ToggleModel; actions: WorkflowActions }) {
  const embed = toggle.id === 'act-embed';
  return (
    <label className={`toggle xrb-toggle-pill xrb-toggle-pill-compact${toggle.runParam ? ' dev-server-toggle' : ''}`} aria-busy={toggle.busy ? true : undefined}
      data-tooltip={toggle.tooltip || undefined}>
      <input type="checkbox" id={toggle.id} data-run-param={toggle.runParam} defaultChecked={toggle.checked} disabled={toggle.disabled}
        onChange={embed ? event => actions.embed(event.currentTarget) : undefined} /> {toggle.label}
    </label>
  );
}

function PlatformField({ platform, actions }: { platform: PlatformModel; actions: WorkflowActions }) {
  const wire = useCallback((group: HTMLDivElement | null) => (group ? actions.wirePlatform(group) : undefined), [actions]);
  return (
    <div className="platform-switch xrb-field-label">
      <span className="platform-title">Platform</span>
      <input type="hidden" name="platform-choice" value={platform.selected} readOnly />
      <div ref={wire} className="platform-options xrb-segmented" role="group" aria-label="Platform"
        onClick={event => {
          const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-choice]');
          if (button && !button.disabled && button.dataset.choice !== platform.selected) actions.choosePlatform(button.dataset.choice!);
        }}>
        {platform.options.map(({ value, label }) => {
          const unavailable = !!platform.warning && value === platform.selected;
          return (
            <button key={value} type="button" data-choice={value} draggable="true" aria-pressed={value === platform.selected}
              disabled={unavailable} data-tooltip={unavailable ? platform.warning! : undefined}>{label}</button>
          );
        })}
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
    <button type="button" id={button.id} className="action-button" aria-busy={button.busy ? true : undefined} disabled={button.disabled}
      aria-label={button.ariaLabel} data-tooltip={button.tooltip} onClick={press}>{button.label}</button>
  );
  const after = spinner ? <BusyAfter label={spinner} /> : null;
  if (!guard) return <>{control}{after}</>;
  const guardProps = { [guard.attribute]: '', 'data-tooltip': guard.tooltip, role: 'group', tabIndex: 0, 'aria-label': guard.ariaLabel };
  return guard.busyGroup
    ? <span className="xrb-busy-group" {...guardProps}>{control}{after}</span>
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
    <section className="publication-fields" aria-label="Publish">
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
    </section>
  );
}

function BuildForm({ model, form, remount }: { model: WorkflowModel; form: BuildFormModel; remount: number }) {
  const { actions } = model;
  const wire = useCallback((element: HTMLFormElement | null) => (element ? actions.wireForm(element) : undefined), [actions]);
  const pkg = form.package;
  const version = useSavedValue(pkg?.version.value);
  return (
    <form key={remount} ref={wire} id="build-settings" className={`xrb-stack${pkg ? ' has-package' : ''}`}>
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
          {pkg.details.publicationText ? <><Help data-package-publication-text="">{pkg.details.publicationText}</Help> <button type="button" className="ghost" data-go-publish="" onClick={actions.goPublish}>Go to Publish</button></> : null}
          {pkg.details.errors.map(message => <span key={message} className="field-error">{message}</span>)}
          {pkg.hint ? <Help data-headset-publication-hint={pkg.hint.headset ? '' : undefined} data-app-publication-hint={pkg.hint.appSettings ? '' : undefined}>{pkg.hint.text}</Help> : null}
        </>
      ) : null}
      {form.publication ? <PublicationFields publication={form.publication} /> : null}
      <span className="field-error">{model.settingsForm ? '' : model.generalError}</span>
    </form>
  );
}

function Item({ tone, className, elapsed, tooltip, title, detail, value }: { tone: string; className?: string; elapsed?: number | null; tooltip?: string; title: ReactNode; detail?: string; value?: ReactNode }) {
  return (
    <div className={`item tone-${tone}${className ? ` ${className}` : ''}`} data-xrb-animation-elapsed={elapsed ?? undefined} data-tooltip={tooltip || undefined}>
      <span className="stripe" />
      <div className="main"><div className="title">{title}</div>{detail ? <div className="detail">{detail}</div> : null}</div>
      <div className="aside">{value ? <div className="value">{value}</div> : null}</div>
    </div>
  );
}

/** A collapsible list section: its heading with the chevron, and the list the chevron folds. */
function Collapsible({ name, label, headingId, listId, className, hidden, heading, actions, children }:
  { name: keyof typeof COLLAPSED; label: string; headingId: string; listId: string; className: string; hidden?: boolean; heading: ReactNode; actions: WorkflowActions; children: (collapsed: boolean) => ReactNode }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const collapsed = readCollapsed(name);
  const toggle = () => {
    writeCollapsed(name, !collapsed);
    actions.animateHeights(() => flushSync(redraw));
  };
  return (
    <section className={className} aria-labelledby={headingId} data-collapsible="" data-collapsed={collapsed ? '' : undefined} hidden={hidden}>
      <div className="collapse-heading" data-collapse-heading="">
        <h2 id={headingId}>{heading}</h2>
        <CollapseButton name={name} controls={listId} collapsed={collapsed} onToggle={toggle} label={label} />
      </div>
      {children(collapsed)}
    </section>
  );
}

function BuildsSection({ actions }: { actions: WorkflowActions }) {
  const { model } = useStore(buildsStore);
  const list = useRef<HTMLDivElement>(null);
  // A row that just arrived or is leaving resumes its animation where it was, rather than restarting on a redraw.
  useLayoutEffect(() => { if (list.current) resumeAnimations(list.current); });
  const rows = model?.rows ?? [];
  return (
    <Collapsible name="builds" label="builds" headingId="packages-title" listId="packages" className="package-history" hidden={rows.length === 0} actions={actions}
      heading={<>Builds <span className="xrb-tab-count" id="packages-count">{String(model?.count ?? 0)}</span></>}>
      {collapsed => (
        <div ref={list} id="packages" className="list" hidden={collapsed}>
          {rows.map((row: BuildRowModel) => (
            <Item key={row.key} tone={row.tone} className={row.className} elapsed={row.animationElapsed} title={row.title} detail={row.detail}
              value={<IconButton icon="trash" label="Delete package" className="xrb-icon-button package-delete" data-file={row.file} data-folder={row.folder} {...tip('Delete package')}
                onClick={() => model!.onDelete(row)} />} />
          ))}
        </div>
      )}
    </Collapsible>
  );
}

function LiveSection({ rows, actions }: { rows: LiveRowModel[]; actions: WorkflowActions }) {
  return (
    <Collapsible name="live" label="live" headingId="publication-live-title" listId="publication-live-list" className="package-history publication-live-section" actions={actions}
      heading={<>Live <span className="xrb-tab-count">{rows.length}</span></>}>
      {collapsed => (
        <div id="publication-live-list" className="list" hidden={collapsed}>
          {rows.map(row => (
            <Item key={row.publisher} tone={row.tone} tooltip={row.tooltip} title={<>
              <a className="publication-live-link" href={row.url} target="_blank" rel="noopener" data-publisher={row.publisher} data-tooltip={row.linkTooltip}>{row.host}</a>
              {row.tail ? <span className="publication-live-tail"> · {row.tail}</span> : null}
            </>} value={<>
              <IconButton icon="trash" label={`Unpublish from ${row.label}`} tooltip="Unpublish" className="xrb-icon-button package-delete publication-live-unpublish" data-publisher={row.publisher}
                aria-busy={row.busy ? true : undefined} disabled={row.locked} onClick={() => actions.unpublish(row.publisher)} />
              {row.busy ? <BusyAfter label="Unpublishing…" /> : null}
            </>} />
          ))}
        </div>
      )}
    </Collapsible>
  );
}

function WorkflowTabs({ model, tools }: { model: WorkflowModel; tools: ReactNode }) {
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  const strip = useRef<HTMLDivElement>(null);
  // Dragging a tab has moved it already and saved the order; React's own order follows it.
  useLayoutEffect(() => {
    const node = strip.current;
    if (!node) return;
    const moved = () => redraw();
    node.addEventListener('xrb-tabs-reordered', moved);
    return () => node.removeEventListener('xrb-tabs-reordered', moved);
  }, []);
  const { actions, tabs, surface } = model;
  if (!tabs) return null;
  const present: Array<{ key: Surface; label: string; disabled: boolean }> = [
    { key: 'display', label: 'Run', disabled: tabs.display.disabled },
    ...(tabs.publish ? [{ key: 'publish' as const, label: 'Publish', disabled: false }] : []),
    { key: 'build', label: 'Build', disabled: tabs.build.disabled },
  ];
  const order = savedTabOrder();
  const rank = (key: string, index: number) => { const at = order?.indexOf(key) ?? -1; return at < 0 ? (order?.length ?? 0) + index : at; };
  const shown = order ? [...present].sort((a, b) => rank(a.key, present.indexOf(a)) - rank(b.key, present.indexOf(b))) : present;
  return (
    <div ref={strip} className="project-workflow-tabs xrb-tabs" role="tablist" aria-label="Project workflow" data-xrb-tabs-id={`project-workflow-${model.projectId}`} data-react-enhance="" data-panel-height-managed="">
      {shown.map(tab => (
        <button key={tab.key} type="button" className="xrb-tab" role="tab" data-surface={tab.key} data-view={tab.key} aria-selected={surface === tab.key}
          data-active={surface === tab.key ? '' : undefined} disabled={tab.disabled} onClick={() => { if (!tab.disabled && tab.key !== surface) actions.selectSurface(tab.key); }}>{tab.label}</button>
      ))}
      <span className="spacer" /><div className="hero-actions">{tools}</div>
    </div>
  );
}

function Notices({ notices }: { notices: NoticeModel }) {
  if (!notices.tags.length && !notices.errors.length) return null;
  return (
    <div className="project-notices">
      {notices.tags.length ? <div className="hero-tag">{notices.tags.map(tag => <span key={tag.text} className="state busy" {...tip(tag.title)}>{tag.text}</span>)}</div> : null}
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
  const wireRun = useCallback((element: HTMLFormElement | null) => (element && actions ? actions.wireForm(element) : undefined), [actions]);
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
  const content: ReactNode = model.lock === 'rebuild'
    ? <p className="empty-note" data-locked-by-rebuild="">Locked until rebuild.</p>
    : (() => {
      const body = (
        <>
          {model.settingsForm ? (
            <form key={`settings-${epoch}`} ref={wireRun} id="settings" data-dropdown-scope={model.scope}>
              <div className="row settings-toolbar">
                {model.platform ? <PlatformField platform={model.platform} actions={actions} /> : null}
                {model.toggles.length ? <div className="settings-tools"><span className="display-options">{model.toggles.map(toggle => <Toggle key={toggle.id} toggle={toggle} actions={actions} />)}</span></div> : null}
              </div>
              <span className="field-error">{model.generalError}</span>
            </form>
          ) : null}
          {model.build ? <BuildForm model={model} form={model.build} remount={epoch} /> : null}
          {model.action ? <div className="project-actions"><ActionRow action={model.action} actions={actions} /></div> : null}
          {model.showBuilds ? <BuildsSection actions={actions} /> : null}
          {model.live ? <LiveSection rows={model.live} actions={actions} /> : null}
        </>
      );
      return lockedByRun ? <fieldset className="xrb-locked-group" disabled>{body}</fieldset> : body;
    })();
  return (
    <section className="card hero project-hero" data-project-id={model.projectId}>
      <WorkflowTabs model={model} tools={tools} />
      <Notices notices={model.notices} />
      <div className="project-surface-content" inert={lockedByRun} data-locked-by-run={lockedByRun ? '' : undefined} {...(lockedByRun ? tip('Stop the running app to publish or build') : {})}>{content}</div>
    </section>
  );
}

let mounted: { host: HTMLElement; root: Root } | null = null;

/**
 * Shows the workflow card in `host` (a React root) with `model`, drawn before this returns so the code after it finds the
 * finished DOM. `remount` marks a redraw from the panel's state: the forms' controls are made again. `animateFrom` eases the
 * card's height from `animateFrom` (measured by the caller before it changed anything) to what this model gives it.
 */
export function showWorkflowCard(host: HTMLElement, model: WorkflowModel, { remount = false, animateFrom = null }: { remount?: boolean; animateFrom?: number | null } = {}) {
  const projectContent = () => host.closest<HTMLElement>('#project-content');
  if (mounted?.host !== host) {
    mounted?.root.unmount();
    host.setAttribute('data-react-root', '');
    mounted = { host, root: createRoot(host) };
    flushSync(() => mounted!.root.render(<WorkflowCard hostRoot={projectContent} />));
  }
  const next = animateFrom !== null ? { ...model, heightFrom: { before: animateFrom } } : model;
  flushSync(() => workflowStore.publish(next, { remount }));
}

/** The card is not shown for this view. */
export function hideWorkflowCard() {
  if (workflowStore.getSnapshot().model) flushSync(() => workflowStore.publish(null));
}

/** Shows the Builds list's rows; the card's Builds section reads them, so a list change redraws only that section. */
export function showBuilds(model: BuildsModel) { flushSync(() => buildsStore.publish(model)); }
