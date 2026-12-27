// The console drawer above the status bar: the resize handle, the toolbar (title, filter chips, clear and hide) and the
// Jobs, Logs and Debug panels. console.js owns the data, the filters and the live events and publishes a model of what
// shows; this file draws it with the ids, classes and data attributes the panel reads.
import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createStore, useStore } from '../../state/store.ts';
import { followLog } from '../../design-system/enhancers/job-log.js';
import { Alert, Badge, CodeBlock, type CodeBlockProps, FilterChip, IconButton, Item, Log, LogEntry, ResizeHandle, tip, Toolbar, type Tone } from '../../design-system/components/index.ts';
import { EmptyState } from '../../design-system/composites/index.ts';

export interface ChipView { id: string; label?: string; tone?: string; ariaLabel: string; tooltip: string; count: number; pressed: boolean }
export interface LogRowView { level: string; source: string; badge: string; text: string; count: number; time: string }
export interface JobCardView {
  id: number; tone: string; title: string; open: boolean; stateClass: Tone; stateText: string; note: string; lines: string;
  detail: { text: string; className: string; queued: boolean } | null;
  cancel: { disabled: boolean; tooltip: string } | null;
}
export interface ExtensionView { id: string; labelledBy: string }
export interface ConsoleModel {
  tab: string;
  title: string;
  heightMin: number; heightMax: number; heightNow: number;
  extensions: ExtensionView[];
  logs: { sources: ChipView[]; debugSources: ChipView[]; levels: ChipView[]; rows: LogRowView[]; emptyText: string; clearDisabled: boolean };
  jobs: { states: ChipView[]; cards: JobCardView[]; emptyText: string; clearDisabled: boolean };
  debugIdleText: string;
}
export interface ConsoleHandlers {
  hide(): void;
  chip(group: 'jobStates' | 'levels' | 'sources', id: string): void;
  clearLogs(): void;
  clearJobs(): void;
  cancelJob(id: number): void;
  jobToggled(id: number, open: boolean): void;
  copyJob(button: HTMLButtonElement, event: Event, id: number): void;
  resizeStart(event: PointerEvent<HTMLElement>): void;
  resizeKey(event: KeyboardEvent<HTMLElement>): void;
  resizeReset(): void;
}

function Chip({ chip, group, attr, kind = '', onChip }: { chip: ChipView; group: 'jobStates' | 'levels' | 'sources'; attr: string; kind?: string; onChip(group: 'jobStates' | 'levels' | 'sources', id: string): void }) {
  const data = { [attr]: chip.id };
  return <FilterChip className={`log-filter ${kind}`.trim()} label={chip.label} tone={chip.tone} count={chip.count} pressed={chip.pressed} {...data} aria-label={chip.ariaLabel} data-tooltip={chip.tooltip} onClick={() => onChip(group, chip.id)} />;
}

function JobLog({ text, copy }: { text: string; copy: CodeBlockProps['copy'] }) {
  const pre = useRef<HTMLPreElement>(null);
  // followLog writes the text itself and follows new output only while the log is at its end.
  useLayoutEffect(() => { followLog(pre.current!).show(text); }, [text]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => followLog(pre.current!).toEnd());
    return () => cancelAnimationFrame(frame);
  }, []);
  return <CodeBlock ref={pre} variant="log" copy={copy} />;
}

function JobCard({ job, handlers }: { job: JobCardView; handlers: ConsoleHandlers }) {
  const detail = job.detail ? <span className={`job-error ${job.detail.className}`} data-job-queued={job.detail.queued ? '' : undefined} {...tip(job.detail.text)}>{job.detail.text}</span> : null;
  const inlineError = job.stateText === 'failed' && detail;
  return (
    <Item tone={job.tone}
      title={inlineError ? <><span className="job-title">{job.title}</span>{inlineError}</> : job.title}
      detail={inlineError ? null : detail}
      value={<>
        {job.cancel ? <IconButton icon="close" className="job-cancel" data-job-cancel={job.id} label={`Cancel ${job.title}`} tooltip={job.cancel.tooltip} disabled={job.cancel.disabled}
          onClick={event => { event.stopPropagation(); handlers.cancelJob(job.id); }} /> : null}
        <Badge tone={job.stateClass}>{job.stateText}</Badge>
      </>}
      body={
        <details open={job.open} data-job={job.id} onToggle={event => handlers.jobToggled(job.id, event.currentTarget.open)}><summary>output{job.note ? <span className="job-time">{job.note}</span> : null}</summary>
          <JobLog text={job.lines} copy={{ label: 'Copy job log', className: 'job-copy', onClick: event => handlers.copyJob(event.currentTarget, event.nativeEvent, job.id) }} />
        </details>
      } />
  );
}

function Drawer({ store, handlers }: { store: ReturnType<typeof createStore<ConsoleModel>>; handlers: ConsoleHandlers }) {
  const { model } = useStore(store);
  if (!model) return null;
  const { tab, logs, jobs } = model;
  const clear = (id: string, label: string, disabled: boolean, onClick: () => void, className: string) => (
    <IconButton icon="close" tone="danger" className={`ds-console-clear ${className}`.trim()} id={id} label={label} tooltip="Clear" disabled={disabled} aria-disabled={disabled} onClick={event => { event.preventDefault(); if (!disabled) onClick(); }} />
  );
  return <>
    <ResizeHandle className="ds-console-resize" orientation="horizontal" label="Resize console" min={model.heightMin} max={model.heightMax} now={model.heightNow}
      onPointerDown={handlers.resizeStart} onKeyDown={handlers.resizeKey} onDoubleClick={handlers.resizeReset} />
    {/* Toolbar, then one strip per contributed tab, then the body: the order the stylesheet lays out. */}
    <Toolbar title={model.title} center={<>
        <div id="activity-log-filters" className="log-filters ds-console-filters" hidden={tab !== 'log'}>
          <div id="log-sources" className="ds-filter-group" role="group" aria-label="Log sources">
            {logs.sources.map(chip => <Chip key={chip.id} chip={chip} group="sources" attr="data-source" onChip={handlers.chip} />)}
            <span id="log-debug" className="log-debug" role="group" aria-label="Plugin debug messages" hidden={logs.debugSources.length === 0}>
              {logs.debugSources.map(chip => <Chip key={chip.id} chip={chip} group="sources" attr="data-source" onChip={handlers.chip} />)}
            </span>
          </div>
          <div className="ds-filter-group" role="group" aria-label="Log levels">
            {logs.levels.map(chip => <Chip key={chip.id} chip={chip} group="levels" attr="data-level" onChip={handlers.chip} />)}
          </div>
        </div>
        <div id="activity-debug-filters" className="log-filters ds-console-filters" hidden={tab !== 'debug'}><span id="run-debug-profile" data-react-island=""></span></div>
        <div id="activity-jobs-filters" className="log-filters ds-filter-group" role="group" aria-label="Jobs by status" hidden={tab !== 'jobs'}>
          {jobs.states.map(chip => <Chip key={chip.id} chip={chip} group="jobStates" attr="data-state" kind="job-filter " onChip={handlers.chip} />)}
        </div>
        {model.extensions.map(extension => <div key={extension.id} id={`activity-${extension.id}-center`} className="ds-extension-center" data-react-island="" hidden={tab !== extension.id}></div>)}
    </>} end={<>
        <span id="activity-log-actions" hidden={tab !== 'log'}>{clear('log-clear', 'Clear logs', logs.clearDisabled, handlers.clearLogs, 'log-clear')}</span>
        <span id="activity-debug-actions" hidden={tab !== 'debug'}></span>
        <span id="activity-jobs-actions" hidden={tab !== 'jobs'}>{clear('jobs-clear', 'Clear jobs', jobs.clearDisabled, handlers.clearJobs, '')}</span>
        {model.extensions.map(extension => <span key={extension.id} id={`activity-${extension.id}-actions`} data-react-island="" hidden={tab !== extension.id}></span>)}
        <button type="button" className="ds-icon-button card-collapse ds-console-close" aria-label="Hide console" data-tooltip="Hide" onClick={handlers.hide}><span className="card-chevron" aria-hidden="true"></span></button>
    </>} />
    {model.extensions.map(extension => <div key={extension.id} className="ds-extension-strip" data-console-strip={extension.id} data-react-island="" hidden={tab !== extension.id}></div>)}
    <div className="ds-console-body">
      <div id="activity-jobs" role="tabpanel" aria-labelledby="activity-jobs-tab" hidden={tab !== 'jobs'}>
        <div id="jobs" className="list">
          {jobs.cards.length ? jobs.cards.map(job => <JobCard key={job.id} job={job} handlers={handlers} />) : <EmptyState>{jobs.emptyText}</EmptyState>}
        </div>
      </div>
      <div id="activity-log" role="tabpanel" aria-labelledby="activity-log-tab" hidden={tab !== 'log'}>
        <Log id="run-log" role="log" aria-live="off" hidden={logs.rows.length === 0}>
          {logs.rows.map((row, index) => <LogEntry key={index} level={row.level} data-source={row.source} badge={row.badge} text={row.text} count={row.count} time={row.time} />)}
        </Log>
        <EmptyState id="log-empty" hidden={logs.rows.length > 0}>{logs.emptyText}</EmptyState>
      </div>
      <div id="activity-debug" role="tabpanel" aria-labelledby="activity-debug-tab" hidden={tab !== 'debug'}>
        {/* The Debug board and its notes are drawn by console-debug.js into these nodes. */}
        <div id="run-card" className="ds-console-debug-card" hidden>
          <Alert id="run-warning" data-react-island="" hidden />
          <EmptyState as="p" id="run-note" data-react-island="" hidden />
          <div id="run-debug" className="run-debug app-debug-grid" data-react-island=""></div>
          <EmptyState as="p" id="run-debug-empty" data-react-island="" hidden />
        </div>
        <EmptyState as="p" id="run-debug-none" data-react-island="">{model.debugIdleText}</EmptyState>
      </div>
      {model.extensions.map(extension => <div key={extension.id} id={`activity-${extension.id}`} className="ds-extension-panel" role="tabpanel" aria-labelledby={extension.labelledBy} data-react-island="" hidden={tab !== extension.id}></div>)}
    </div>
  </>;
}

export interface ConsoleView { publish(model: ConsoleModel): void; dispose(): void }

/** Draws the drawer into `drawer` (the section the console created, already in the page). */
export function drawConsole(drawer: HTMLElement, handlers: ConsoleHandlers): ConsoleView {
  const store = createStore<ConsoleModel>();
  const root = createRoot(drawer);
  flushSync(() => root.render(<Drawer store={store} handlers={handlers} />));
  return { publish: model => flushSync(() => store.publish(model)), dispose: () => root.unmount() };
}
