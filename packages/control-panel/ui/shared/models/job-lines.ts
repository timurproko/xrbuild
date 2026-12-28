// Job output rules shared by the panel server and its pages: which lines a long job keeps, the pipeline stage it is in,
// and the progress its own lines report. The server and the page apply the same rules to the same lines.

export type PipelineStage = 'resolve' | 'stage' | 'verify' | 'target';
export type JobProgress = { phase: PipelineStage; activity: string; at: number; total: number | null };
type JobLike = { [key: string]: any };

/** Only explicit maintenance attempts affect the status bar's recovery priority. */
export const isMaintenanceAttempt = ({ kind, title }: JobLike) => kind === 'update' || kind === 'host-rebuild' || kind === 'web-build' && title?.startsWith('rebuild:');

/** A numeric ID is a row number, not a job identity across panel restarts. */
export function sameJobInstance(a: JobLike | null | undefined, b: JobLike | null | undefined): boolean {
  if (!a || !b || a.id !== b.id) return false;
  if (a.instance || b.instance) return !!a.instance && a.instance === b.instance;
  // Older panels and fixtures may omit the stable identity. Still reject a known conflicting job.
  const aTime = a.queuedMs ?? a.startedMs, bTime = b.queuedMs ?? b.startedMs;
  return !(a.kind && b.kind && a.kind !== b.kind || a.title && b.title && a.title !== b.title || aTime && bTime && aTime !== bTime);
}
const jobRank = (state: string) => state === 'queued' ? 0 : state === 'running' ? 1 : 2;
/** Merge a summary with streamed state/output only when it is the very same job. */
export function mergeJobSnapshot(snapshot: JobLike, live: JobLike): JobLike {
  if (!sameJobInstance(snapshot, live)) return { ...snapshot, lines: snapshot.lines ?? [] };
  return { ...(live.kind && jobRank(live.state) > jobRank(snapshot.state) ? live : snapshot),
    lines: live.lines?.length ? live.lines : snapshot.lines ?? [] };
}

/** The most lines one job keeps. */
export const MAX_JOB_LINES = 2000;
/** Lines a job never trims before ordinary output, up to a quarter of its lines: the plan, warnings, measurements, ends. */
const KEPT = /^(?:pipeline: |measurement: |warning: |closure: |prerequisite |FAILED|error: |Error: |installed payload: |target archive bytes: |\S+ package of |(?:resolve|stage|verify|target): .+ done: |check .+: (?:done in|failed after) )/;
const STAGES = ['resolve', 'stage', 'verify', 'target'];
const PROGRESS = /^(resolve|stage|verify|target): ([a-z][a-z ]*?) \[([\d,]+)(?:\/([\d,]+))?\]/;
const DONE = /^(resolve|stage|verify|target): ([a-z][a-z ]*?) done: /;
/** A packager's own archive entry (`[ 12/137]  4.0%  …`), read only while the job is in its target stage. */
/** A packager entry is kept, not replaced, when no entry was kept for this long, so a slow percent never looks frozen. */
export const JOB_LINE_QUIET_MS = 10000;
/** When each job's lines last kept a packager entry. */
const keptAt = new WeakMap();
/** `[n/N]`, the counts with or without thousands separators, padded inside or after the brackets. */
const ARCHIVE_ENTRY = /^\s*\[\s*([\d,]+)\/([\d,]+)\]/;
const number = (text: string) => Number(text.replaceAll(',', ''));
const LABELS: Record<string, string> = {
  'checking mesh runtime': 'Checking the mesh runtime',
  'checking payloads': 'Checking plugin payloads',
  'copying': 'Staging files',
  'checking copies': 'Checking staged files',
  'scanning': 'Scanning the package',
  'fingerprinting': 'Fingerprinting the package',
  'checking the staged tree': 'Checking the staged tree',
  'writing the archive': 'Writing the archive',
};
const STAGE_TEXT: Record<string, string> = { resolve: 'Resolving the package inputs…', stage: 'Staging files…', verify: 'Verifying the package…', target: 'Building the package…' };

/** A plugin setup's byte count as core formats it (`download: 18.1 MB of 53.3 MB (34%)`); group 1 is its step. */
const SETUP_BYTES = /^([a-z][a-z0-9-]{0,31}): \d+\.\d MB of \d+\.\d MB \(\d{1,3}%\)$/;
/** Any count of a plugin setup step: a byte count, or an item count with its optional item (`self-check: 3 of 7 (42%) · torch`). */
const SETUP_COUNT = /^([a-z][a-z0-9-]{0,31}): (?:\d+\.\d MB of \d+\.\d MB|\d+ of \d+) \(\d{1,3}%\)(?: · .*)?$/;

export const keptJobLine = (text: unknown): boolean => KEPT.test(String(text));

/** A packager's archive entry and its whole percent, or null. */
function archiveEntry(text: unknown): { total: number; percent: number } | null {
  const entry = ARCHIVE_ENTRY.exec(String(text));
  if (!entry) return null;
  const at = number(entry[1]), total = number(entry[2]);
  return total > 0 ? { total, percent: Math.floor(at * 100 / total) } : null;
}

/**
 * Appends one output line of a job in the given pipeline stage and trims the lines. In the target stage a packager that
 * prints one `[n/N]` line per archive entry keeps only the latest entry of each whole percent: a new entry replaces the
 * one just before it when both are in the same percent, unless no entry was kept for `quietMs`, and blank lines right
 * after an entry are dropped. A plugin setup's byte count is one line of its step that updates in place: a count of the
 * same step replaces the byte count just before it, so a download reads as one line and the step's closing item count
 * (`packages: 12 of 12 (100%)`) takes its place. Item counts after an item count stay one line per item. Every other
 * line is kept as it came. The server and the page append with the same rule.
 */
export function appendJobLine(lines: string[], text: string, stage: string | null = null, max = MAX_JOB_LINES, now = Date.now(), quietMs = JOB_LINE_QUIET_MS): string[] {
  const counting = lines.length ? SETUP_BYTES.exec(String(lines[lines.length - 1]))?.[1] : undefined;
  if (counting && SETUP_COUNT.exec(String(text))?.[1] === counting) { lines[lines.length - 1] = text; return lines; }
  const target = (pipelineStage(text) ?? stage) === 'target';
  const last = target && lines.length ? archiveEntry(lines[lines.length - 1]) : null;
  if (last && !String(text).trim()) return lines;
  const entry = target ? archiveEntry(text) : null;
  if (entry && last && entry.total === last.total && entry.percent === last.percent && now - (keptAt.get(lines) ?? now) < quietMs) lines[lines.length - 1] = text;
  else {
    lines.push(text);
    if (entry) keptAt.set(lines, now);
  }
  return trimJobLines(lines, max);
}

/**
 * Trims a job's lines in place to at most `max`, dropping the oldest ordinary line first, so per-file output never
 * pushes out the plan, warnings, measurements or the final error. Kept lines gather at the start as older ordinary lines
 * go; once a quarter of the lines are kept lines there, the oldest of them goes instead.
 */
export function trimJobLines(lines: string[], max = MAX_JOB_LINES): string[] {
  const cap = Math.max(1, Math.floor(max / 4));
  while (lines.length > max) {
    let first = 0;
    while (first < lines.length && first < cap && keptJobLine(lines[first])) first++;
    lines.splice(first < cap && first < lines.length ? first : 0, 1);
  }
  return lines;
}

/** The pipeline stage a `pipeline: <stage>` line enters, or null. */
export function pipelineStage(text: unknown): PipelineStage | null {
  const stage = /^pipeline: (resolve|stage|verify|target)(?:\s|$)/.exec(String(text))?.[1] as PipelineStage | undefined;
  return stage ?? null;
}

/** The pipeline stage as a step of the whole pipeline. */
export function stageProgress(stage: string | null | undefined): { at: number; total: number } | null {
  const at = STAGES.indexOf(stage ?? '') + 1;
  return at ? { at, total: STAGES.length } : null;
}

/**
 * The progress one line reports: an object for a progress line, null for a line that ends that activity, undefined
 * for any other line. A packager's archive entries count only in the target stage.
 */
export function lineProgress(text: unknown, stage: string | null = null): JobProgress | null | undefined {
  const line = String(text);
  const own = PROGRESS.exec(line);
  if (own) return { phase: own[1] as PipelineStage, activity: own[2], at: Number(own[3].replaceAll(',', '')), total: own[4] ? Number(own[4].replaceAll(',', '')) : null };
  if (DONE.test(line)) return null;
  const entry = stage === 'target' ? ARCHIVE_ENTRY.exec(line) : null;
  if (entry) return { phase: 'target', activity: 'writing the archive', at: number(entry[1]), total: number(entry[2]) };
  return undefined;
}

const count = (value: number) => Number(value).toLocaleString('en-US');

/** The package dialog subtitle for a running job: its current activity and count, else its stage, else null. */
export function progressText(job: JobLike | null | undefined): string | null {
  const progress = job?.progress;
  if (progress && Number.isSafeInteger(progress.at)) {
    const label = LABELS[progress.activity] ?? `${progress.activity[0].toUpperCase()}${progress.activity.slice(1)}`;
    return Number.isSafeInteger(progress.total) && progress.total > 0
      ? `${label}: ${count(Math.min(progress.at, progress.total))} of ${count(progress.total)}`
      : `${label}: ${count(progress.at)} files`;
  }
  return STAGE_TEXT[job?.stage] ?? null;
}

/**
 * A job line as the progress dialog's log shows it: a progress line loses its `<phase>: <activity> ` prefix, because
 * the dialog's description line names that activity (`[20,846/22,907]  91%  3,066 MB …`). Every other line, and the
 * stored job log, stay whole.
 */
export function displayJobLine(text: unknown): string {
  const line = String(text), own = PROGRESS.exec(line);
  return own ? line.slice(own.index + own[1].length + 2 + own[2].length + 1) : line;
}

const PIPELINE_TEXT: Record<string, string> = {
  'resolve': 'Resolving the package inputs…', 'stage': 'Staging files…', 'verify': 'Verifying the package…',
  'resolve source': 'Resolving the app source…', 'stage source': 'Staging the app source…', 'verify source': 'Verifying the source…',
  'target source': 'Writing the source archive…',
};
/** What runs once an activity is done, until the next one reports: `<phase>: <activity>` → description. */
const AFTER: Record<string, string> = {
  'resolve: checking mesh runtime': 'Resolving the package inputs…', 'resolve: checking payloads': 'Resolving the package inputs…',
  'stage: copying': 'Checking prerequisites and plugins…', 'stage: checking mesh runtime': 'Checking staged files…',
  'stage: checking copies': 'Summarizing the package contents…', 'verify: scanning': 'Verifying the package…',
};
/** Lines that start a named step of a target, read from the end of the job's lines. */
const TARGET_STEPS: Array<[RegExp, string]> = [
  [/^installed payload: /, 'Finishing the package…'],
  [/^measurement: target completed /, 'Checking the archive against the package…'],
  [/^desktop candidate: /, 'Checking the staged tree…'],
  [/^desktop folder: /, 'Writing the archive…'],
  [/^source export: /, 'Finishing the source archive…'],
];

/**
 * A job dialog's description for a running job: the activity running now as a plain sentence (`Scanning the package…`),
 * from the job's own lines, in step with the log's latest header; its count shows once, in the log. Between counted
 * activities it names the step that runs then (`Writing the archive…`), so a named activity never shows as the
 * stage's generic text. Null before the pipeline starts.
 */
export function activityText(job: JobLike | null | undefined): string | null {
  const lines = job?.lines ?? [], stage = job?.stage ?? null;
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = String(lines[i]);
    const entered = /^pipeline: (\S+)(?: (\S+))?/.exec(line);
    if (entered) {
      const key = entered[2] ? `${entered[1]} ${entered[2]}` : entered[1];
      return PIPELINE_TEXT[key] ?? (entered[1] === 'target' ? `Building the ${entered[2] ?? ''} package…`.replace('  ', ' ') : null);
    }
    const progress = lineProgress(line, stage);
    if (progress) return `${LABELS[progress.activity] ?? `${progress.activity[0].toUpperCase()}${progress.activity.slice(1)}`}…`;
    const done = DONE.exec(line);
    if (done) {
      if (done[1] !== 'target') return AFTER[`${done[1]}: ${done[2]}`] ?? progressText({ stage: done[1] });
      // A target's staged trees are checked before it builds, after it builds, and after its archive is reconciled.
      let built = false;
      for (let j = i - 1; j >= 0 && !/^pipeline: /.test(String(lines[j])); j--) if (/^measurement: target completed /.test(String(lines[j]))) { built = true; break; }
      return built ? 'Publishing the package…' : 'Preparing the package folder…';
    }
    if (/^check .+: (?:done in|failed after) /.test(line) && stage === 'stage') return AFTER['stage: copying'];
    const step = TARGET_STEPS.find(([pattern]) => pattern.test(line));
    if (step) return step[1];
  }
  return null;
}

/**
 * A job's lines as a job dialog's log shows them, each piece once: an activity's original `<phase>: <activity>` line
 * is its header, written once when it starts (after a blank line), and its progress lines and closing `done:` summary
 * follow under it without that prefix. Lines of activities that run at the same time gather under their own headers.
 * A packager's archive entries in the target stage go under `target: writing the archive`. Every other line shows as
 * it is, in order. The stored job log keeps every full line.
 */
export function displayJobLines(lines: readonly unknown[] = []): string[] {
  const shown: string[] = [], open = new Map<string, number>();
  let stage = null;
  // Puts a line at the end of its activity's block, moving the blocks below it down.
  const place = (header: string, text: string) => {
    const at = open.get(header)! + 1;
    shown.splice(at, 0, text);
    for (const [key, end] of open) if (end >= at) open.set(key, end + 1);
    open.set(header, at);
  };
  for (const raw of lines) {
    const text = String(raw);
    stage = pipelineStage(text) ?? stage;
    const own = PROGRESS.exec(text), entry = !own && stage === 'target' && ARCHIVE_ENTRY.test(text);
    if (own || entry) {
      const header = own ? `${own[1]}: ${own[2]}` : 'target: writing the archive';
      if (open.has(header)) place(header, displayJobLine(text));
      else { if (shown.length) shown.push(''); shown.push(header, displayJobLine(text)); open.set(header, shown.length - 1); }
      continue;
    }
    const done = DONE.exec(text), header = done && `${done[1]}: ${done[2]}`;
    if (done && header && open.has(header)) { place(header, text.slice(header.length + 1)); open.delete(header); continue; }
    if (entry === false && stage === 'target' && !text.trim() && open.has('target: writing the archive')) continue;
    shown.push(text);
  }
  return shown;
}

/**
 * A failed job's short summary for a job dialog's description: the failure's first clause (the text before its first
 * `: `), as a sentence with a capital first letter and no trailing detail, e.g. `could not create package archive:
 * Exception calling …` → `Could not create package archive`. A leading `Error:`/`FAILED:` label is skipped. When the
 * first clause is not a readable sentence (a path, a code like ENOENT, exception text), it is `fallback`. The full
 * error stays in the log (`FAILED: …`).
 */
/** Toast copy is independent of technical diagnostics, which remain in the job log. */
export function jobFailureMessage(job: JobLike): string {
  const operation: Record<string, string> = { publish: 'publishing', update: 'updating', activate: 'activating the release', 'delete-release': 'deleting the release', unpublish: 'unpublishing' };
  const kind: Record<string, string> = { run: 'preparing the app', 'preview-run': 'preparing the app', 'source-export': 'exporting source', package: 'building the package',
    'packager-setup': 'installing support', 'tool-setup': 'installing tools', 'headset-runtime': 'installing XR Build Dev', publication: 'publishing', 'icon-render': 'rendering the icon',
    'cache-cleanup': 'cleaning the cache', 'desktop-setup': 'setting up Desktop', 'mesh-setup': 'installing hand mesh support', update: 'updating',
    'project-refresh': 'refreshing the app', 'publisher-account': 'signing in', 'publisher-setup': 'setting up the publisher' };
  const work = (job.kind === 'publication' && Object.hasOwn(operation, job.operation) ? operation[job.operation] : undefined)
    ?? (Object.hasOwn(kind, job.kind) ? kind[job.kind] : 'building');
  if (job.failureCode === 'inputs-changed') return `Files changed while ${work}, so try again.`;
  if (job.failureCode === 'prerequisite-failed') return 'An earlier step did not finish, so try again.';
  return `Something went wrong while ${work}.`;
}

export function failureSummary(error: unknown, fallback = 'The job failed; the log below shows why.'): string {
  let text = String(error ?? '').split(/\r?\n/)[0].trim();
  // A program fault (TypeError, RangeError…) is raw exception text, never a summary.
  if (/^(?!Error\b)[A-Z][A-Za-z]*Error\s*:/.test(text)) return fallback;
  const exit = /^exit code (-?\d+)$/i.exec(text);
  if (exit) return `A command failed (exit code ${exit[1]})`;
  text = text.replace(/^(?:(?:[A-Za-z]*Error|Exception|FAILED|error|failed|Warning|warning)\s*:\s*)+/, '');
  // A one-word step label (`Pull: …`, `ENOENT: …`) names where it failed; the summary is what follows it.
  text = text.replace(/^[A-Za-z]+:\s+(?=\S)/, '');
  const clause = text.split(/:\s/)[0].replace(/[\s.:;,]+$/u, '').trim();
  const readable = clause.length >= 3 && clause.length <= 120 && /\s/.test(clause) && /^[\p{L}"'(]/u.test(clause)
    && !/[\\/{}<>|`]|\bexception\b|\bat\s+\S+\s*\(|^[A-Z0-9_]+$/i.test(clause);
  return readable ? `${clause[0].toLocaleUpperCase()}${clause.slice(1)}` : fallback;
}

/**
 * A queued job's one-line state: what it waits for (the job runner starts it by itself, in order, when that ends), or
 * null when the job is not queued.
 */
export function queuedJobText(job: JobLike | null | undefined): string | null {
  if (job?.state !== 'queued') return null;
  return job.waitingFor ? `Queued: waiting for “${job.waitingFor}” to finish. It starts by itself.` : 'Queued: it starts by itself.';
}

/** The short names of the steps a job prepares before its own work, from the `Rebuild: <step>` line that opens each. */
const PREPARATION_STEPS: Array<[RegExp, string]> = [
  [/^Rebuild: install workspace packages/, 'Installing'],
  [/^Rebuild: prepare application components/, 'Preparing'],
  [/^Rebuild: compile the host/, 'Compiling'],
  [/^Rebuild: prepare plugin contributions/, 'Plugins'],
  [/^Rebuild: apps\b/, 'Building'],
];

/**
 * The step a Run, Build or Publish is at while it prepares what it needs first, as its own control shows it, in one short word that fits the header's status slot: the newest
 * step line of the job's log. Null once the job has none, or when it has not started.
 */
export function preparationStepText(job: JobLike | null | undefined): string | null {
  if (!job || !['queued', 'running'].includes(job.state)) return null;
  for (let i = (job.lines?.length ?? 0) - 1; i >= 0; i--) {
    const line = String(job.lines[i]);
    const step = PREPARATION_STEPS.find(([pattern]) => pattern.test(line));
    if (step) return step[1];
    const app = /^(.+?): rebuilding \(/.exec(line);
    if (app) return 'Building';
  }
  return job.state === 'queued' ? 'Queued' : null;
}
