// The console drawer above the status bar: the resize handle, the toolbar (title, filter chips, clear and hide) and the
// Jobs, Logs and Debug panels. console.js owns the data, the filters and the live events and publishes a model of what
// shows; this file draws it with the ids, classes and data attributes the panel reads.
import { useLayoutEffect, useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { createStore, useStore } from '../store.ts';
import { iconSvg } from '../../design-system.js';
import { followLog } from '../../job-log.js';
import { tip } from '../blocks.tsx';

export interface ChipView { id: string; label?: string; tone?: string; ariaLabel: string; tooltip: string; count: number; pressed: boolean }
export interface LogRowView { level: string; source: string; badge: string; text: string; count: number; time: string }
export interface JobCardView {
  id: number; tone: string; title: string; open: boolean; stateClass: string; stateText: string; note: string; lines: string;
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

function Count({ value }: { value: number }) {
  // The chip keeps room for the most digits it has shown, so the chip row never shifts.
  const digits = useRef(1);
  const text = String(value);
  digits.current = Math.max(digits.current, text.length);
  return <span className="n xrb-filter-count" data-digits={digits.current} style={{ minWidth: `${digits.current}ch` }}>{text}</span>;
}

function Chip({ chip, group, attr, kind = '', onChip }: { chip: ChipView; group: 'jobStates' | 'levels' | 'sources'; attr: string; kind?: string; onChip(group: 'jobStates' | 'levels' | 'sources', id: string): void }) {
  const data = { [attr]: chip.id, ...(chip.tone ? { 'data-tone': chip.tone } : {}) };
  return (
    <button type="button" className={`log-filter ${kind}xrb-filter-chip`} aria-pressed={chip.pressed} {...data} aria-label={chip.ariaLabel} data-tooltip={chip.tooltip} onClick={() => onChip(group, chip.id)}>
      {chip.label ? <span className="xrb-filter-label">{chip.label}</span> : <span className="ico xrb-filter-indicator" aria-hidden="true"></span>}
      <Count value={chip.count} />
    </button>
  );
}

function JobLog({ text }: { text: string }) {
  const pre = useRef<HTMLPreElement>(null);
  // followLog writes the text itself and follows new output only while the log is at its end.
  useLayoutEffect(() => { followLog(pre.current!).show(text); }, [text]);
  useLayoutEffect(() => {
    const frame = requestAnimationFrame(() => followLog(pre.current!).toEnd());
    return () => cancelAnimationFrame(frame);
  }, []);
  return <pre ref={pre} className="log"></pre>;
}

function JobCard({ job, handlers }: { job: JobCardView; handlers: ConsoleHandlers }) {
  return (
    <div className={`item tone-${job.tone}`}>
      <span className="stripe"></span>
      <div className="main"><div className="title">{job.title}</div>
        {job.detail ? <div className="detail"><span className={`job-error ${job.detail.className}`} data-job-queued={job.detail.queued ? '' : undefined} {...tip(job.detail.text)}>{job.detail.text}</span></div> : null}
      </div>
      <div className="aside">
        <div className="value"><span className={`state ${job.stateClass}`}>{job.stateText}</span>
          {job.cancel ? <button type="button" className="xrb-icon-button job-cancel" data-job-cancel={job.id} aria-label={`Cancel ${job.title}`} data-tooltip={job.cancel.tooltip} disabled={job.cancel.disabled}
            onClick={event => { event.stopPropagation(); handlers.cancelJob(job.id); }} dangerouslySetInnerHTML={{ __html: iconSvg('close') }} /> : null}
        </div>
        {job.note ? <div className="detail">{job.note}</div> : null}
      </div>
      <div className="body">
        <details open={job.open} data-job={job.id} onToggle={event => handlers.jobToggled(job.id, event.currentTarget.open)}><summary>output</summary>
          <div className="xrb-copy-block"><button type="button" className="xrb-icon-button xrb-copy-action job-copy" aria-label="Copy job log" onClick={event => handlers.copyJob(event.currentTarget, event.nativeEvent, job.id)} dangerouslySetInnerHTML={{ __html: iconSvg('copy') }} />
            <JobLog text={job.lines} />
          </div>
        </details>
      </div>
    </div>
  );
}

function Drawer({ store, handlers }: { store: ReturnType<typeof createStore<ConsoleModel>>; handlers: ConsoleHandlers }) {
  const { model } = useStore(store);
  if (!model) return null;
  const { tab, logs, jobs } = model;
  const clear = (id: string, label: string, disabled: boolean, onClick: () => void, className: string) => (
    <button type="button" className={`xrb-icon-button xrb-console-clear ${className}`.trim()} id={id} aria-label={label} data-tooltip="Clear" disabled={disabled} aria-disabled={disabled} onClick={event => { event.preventDefault(); if (!disabled) onClick(); }}
      dangerouslySetInnerHTML={{ __html: iconSvg('close') }} />
  );
  return <>
    <div className="xrb-console-resize" role="separator" aria-orientation="horizontal" aria-label="Resize console" tabIndex={0} aria-valuemin={model.heightMin} aria-valuemax={model.heightMax} aria-valuenow={model.heightNow}
      onPointerDown={handlers.resizeStart} onKeyDown={handlers.resizeKey} onDoubleClick={handlers.resizeReset}></div>
    {/* Toolbar, then one strip per contributed tab, then the body: the order the stylesheet lays out. */}
    <div className="xrb-tab-toolbar">
      <span className="xrb-console-title">{model.title}</span>
      <div className="xrb-tab-toolbar-center">
        <div id="activity-log-filters" className="log-filters xrb-console-filters" hidden={tab !== 'log'}>
          <div id="log-sources" className="xrb-filter-group" role="group" aria-label="Log sources">
            {logs.sources.map(chip => <Chip key={chip.id} chip={chip} group="sources" attr="data-source" onChip={handlers.chip} />)}
            <span id="log-debug" className="log-debug" role="group" aria-label="Plugin debug messages" hidden={logs.debugSources.length === 0}>
              {logs.debugSources.map(chip => <Chip key={chip.id} chip={chip} group="sources" attr="data-source" onChip={handlers.chip} />)}
            </span>
          </div>
          <div className="xrb-filter-group" role="group" aria-label="Log levels">
            {logs.levels.map(chip => <Chip key={chip.id} chip={chip} group="levels" attr="data-level" onChip={handlers.chip} />)}
          </div>
        </div>
        <div id="activity-debug-filters" className="log-filters xrb-console-filters" hidden={tab !== 'debug'}><span id="run-debug-profile" data-react-island=""></span></div>
        <div id="activity-jobs-filters" className="log-filters xrb-filter-group" role="group" aria-label="Jobs by status" hidden={tab !== 'jobs'}>
          {jobs.states.map(chip => <Chip key={chip.id} chip={chip} group="jobStates" attr="data-state" kind="job-filter " onChip={handlers.chip} />)}
        </div>
      </div>
      <div className="xrb-tab-toolbar-end">
        <span id="activity-log-actions" hidden={tab !== 'log'}>{clear('log-clear', 'Clear logs', logs.clearDisabled, handlers.clearLogs, 'log-clear')}</span>
        <span id="activity-debug-actions" hidden={tab !== 'debug'}></span>
        <span id="activity-jobs-actions" hidden={tab !== 'jobs'}>{clear('jobs-clear', 'Clear jobs', jobs.clearDisabled, handlers.clearJobs, '')}</span>
        {model.extensions.map(extension => <span key={extension.id} id={`activity-${extension.id}-actions`} data-react-island="" hidden={tab !== extension.id}></span>)}
        <button type="button" className="xrb-icon-button card-collapse xrb-console-close" aria-label="Hide console" data-tooltip="Hide" onClick={handlers.hide}><span className="card-chevron" aria-hidden="true"></span></button>
      </div>
    </div>
    {model.extensions.map(extension => <div key={extension.id} className="xrb-extension-strip" data-console-strip={extension.id} data-react-island="" hidden={tab !== extension.id}></div>)}
    <div className="xrb-console-body">
      <div id="activity-jobs" role="tabpanel" aria-labelledby="activity-jobs-tab" hidden={tab !== 'jobs'}>
        <div id="jobs" className="list">
          {jobs.cards.length ? jobs.cards.map(job => <JobCard key={job.id} job={job} handlers={handlers} />) : <div className="empty-note">{jobs.emptyText}</div>}
        </div>
      </div>
      <div id="activity-log" role="tabpanel" aria-labelledby="activity-log-tab" hidden={tab !== 'log'}>
        <div id="run-log" className="console" role="log" aria-live="off" hidden={logs.rows.length === 0}>
          {logs.rows.map((row, index) => (
            <div key={index} className={`entry ${row.level}`} data-source={row.source}>
              <span className="src">{row.badge ? <span className="badge">{row.badge}</span> : null}</span>
              <span className="msg">{row.text}{row.count > 1 ? <>{' '}<span className="count">×{row.count}</span></> : null}</span>
              <span className="time">{row.time}</span>
            </div>
          ))}
        </div>
        <div id="log-empty" className="empty-note" hidden={logs.rows.length > 0}>{logs.emptyText}</div>
      </div>
      <div id="activity-debug" role="tabpanel" aria-labelledby="activity-debug-tab" hidden={tab !== 'debug'}>
        {/* The Debug board and its notes are drawn by console-debug.js into these nodes. */}
        <div id="run-card" className="xrb-console-debug-card" hidden>
          <div id="run-warning" className="warning" data-react-island="" hidden></div>
          <p id="run-note" className="empty-note" data-react-island="" hidden></p>
          <div id="run-debug" className="run-debug app-debug-grid" data-react-island=""></div>
          <p id="run-debug-empty" className="empty-note" data-react-island="" hidden></p>
        </div>
        <p id="run-debug-none" className="empty-note" data-react-island="">{model.debugIdleText}</p>
      </div>
      {model.extensions.map(extension => <div key={extension.id} id={`activity-${extension.id}`} className="xrb-extension-panel" role="tabpanel" aria-labelledby={extension.labelledBy} data-react-island="" hidden={tab !== extension.id}></div>)}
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
