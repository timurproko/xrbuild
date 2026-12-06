// Job output rules shared by the panel server and its pages: which lines a long job keeps, the pipeline stage it is in,
// and the progress its own lines report. The server and the page apply the same rules to the same lines.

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
const ARCHIVE_ENTRY = /^\[\s*(\d+)\/(\d+)\]/;
const LABELS = {
  'checking mesh runtime': 'Checking the mesh runtime',
  'checking payloads': 'Checking plugin payloads',
  'copying': 'Staging files',
  'checking copies': 'Checking staged files',
  'scanning': 'Scanning the package',
  'fingerprinting': 'Fingerprinting the package',
  'checking the staged tree': 'Checking the staged tree',
  'writing the archive': 'Writing the archive',
};
const STAGE_TEXT = { resolve: 'Resolving the package inputs…', stage: 'Staging files…', verify: 'Verifying the package…', target: 'Building the package…' };

export const keptJobLine = (text) => KEPT.test(String(text));

/** A packager's archive entry and its whole percent, or null. */
function archiveEntry(text) {
  const entry = ARCHIVE_ENTRY.exec(String(text));
  if (!entry) return null;
  const at = Number(entry[1]), total = Number(entry[2]);
  return total > 0 ? { total, percent: Math.floor(at * 100 / total) } : null;
}

/**
 * Appends one output line of a job in the given pipeline stage and trims the lines. In the target stage a packager that
 * prints one `[n/N]` line per archive entry keeps only the latest entry of each whole percent: a new entry replaces the
 * one just before it when both are in the same percent, unless no entry was kept for `quietMs`, and blank lines right
 * after an entry are dropped. Every other line is kept as it came. The server and the page append with the same rule.
 */
export function appendJobLine(lines, text, stage = null, max = MAX_JOB_LINES, now = Date.now(), quietMs = JOB_LINE_QUIET_MS) {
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
export function trimJobLines(lines, max = MAX_JOB_LINES) {
  const cap = Math.max(1, Math.floor(max / 4));
  while (lines.length > max) {
    let first = 0;
    while (first < lines.length && first < cap && keptJobLine(lines[first])) first++;
    lines.splice(first < cap && first < lines.length ? first : 0, 1);
  }
  return lines;
}

/** The pipeline stage a `pipeline: <stage>` line enters, or null. */
export function pipelineStage(text) {
  const stage = /^pipeline: (resolve|stage|verify|target)(?:\s|$)/.exec(String(text))?.[1];
  return stage ?? null;
}

/** The pipeline stage as a step of the whole pipeline. */
export function stageProgress(stage) {
  const at = STAGES.indexOf(stage) + 1;
  return at ? { at, total: STAGES.length } : null;
}

/**
 * The progress one line reports: an object for a progress line, null for a line that ends that activity, undefined
 * for any other line. A packager's archive entries count only in the target stage.
 */
export function lineProgress(text, stage = null) {
  const line = String(text);
  const own = PROGRESS.exec(line);
  if (own) return { phase: own[1], activity: own[2], at: Number(own[3].replaceAll(',', '')), total: own[4] ? Number(own[4].replaceAll(',', '')) : null };
  if (DONE.test(line)) return null;
  const entry = stage === 'target' ? ARCHIVE_ENTRY.exec(line) : null;
  if (entry) return { phase: 'target', activity: 'writing the archive', at: Number(entry[1]), total: Number(entry[2]) };
  return undefined;
}

const count = (value) => Number(value).toLocaleString('en-US');

/** The package dialog subtitle for a running job: its current activity and count, else its stage, else null. */
export function progressText(job) {
  const progress = job?.progress;
  if (progress && Number.isSafeInteger(progress.at)) {
    const label = LABELS[progress.activity] ?? `${progress.activity[0].toUpperCase()}${progress.activity.slice(1)}`;
    return Number.isSafeInteger(progress.total) && progress.total > 0
      ? `${label}: ${count(Math.min(progress.at, progress.total))} of ${count(progress.total)}`
      : `${label}: ${count(progress.at)} files`;
  }
  return STAGE_TEXT[job?.stage] ?? null;
}
