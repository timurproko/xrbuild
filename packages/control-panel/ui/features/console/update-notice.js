// An Update that left the workspace on its branch (uncommitted changes or unmerged commits) is not a failed Update:
// the page shows one dismissible notice with Details, and the same text goes to Logs. When the Update restarts the
// panel, the notice is carried across that restart's page reload and shown again on the page that started it.
import { showErrorDialog } from '../../design-system/enhancers/error-dialog.js';
import { toast } from '../../design-system/enhancers/toast.js';
import { readJobLog } from '../../design-system/enhancers/job-log.js';

export const UPDATE_NOTICE_ID = 'update-notice';
const CARRY_KEY = 'panel.updateNotice';
const CARRY_HELD_KEY = 'panel.updateHeld';
const HELD_JOB_KEY = 'panel.updateHeldJob';
// The restart waits for an app run or recording to stop; a notice older than this belongs to an earlier Update.
const CARRY_MS = 30 * 60_000;

export const repoLabel = repo => (repo.roles ?? [repo.role]).map(role => role === 'core' ? 'Core' : 'Workspace').join('/');

/** Every repository's full revisions and problem, then unfinished steps: the copyable block of an Update result. */
/** Why a held branch needs the person, in the words of the recorded hold reason: a merge, an unsaved clash or a local commit. */
const heldProblem = (repo, files) => repo.heldReason === 'unsaved' ? `moving it to origin/${repo.defaultBranch ?? 'main'} clashes with your unsaved edits in ${files}. Save or undo that line in each file, then run Update again.`
  : repo.heldReason === 'commit' ? `one of your local commits clashes with origin/${repo.defaultBranch ?? 'main'} in ${files}. Resolve that commit yourself, then run Update again.`
  : `origin/${repo.defaultBranch ?? 'main'} conflicts with it in ${files}. Merge it into the branch yourself, then run Update again.`;

/** The core cannot hold a branch, so it refuses with the hold's own words: keep that recovery advice next to the files instead of the generic overwrite line. */
export const heldRefusal = repo => /was left as it is:/.test(repo.error ?? '') ? repo.error.replace(/^\w+:\s*(?:Core|Workspace):\s*/i, '') : null;

export function updateDetails(result, error = '') {
  const repos = result?.repositories ?? [];
  const pending = result?.steps?.filter(step => ['failed', 'deferred', 'pending-activation'].includes(step.state)) ?? [];
  const lines = repos.flatMap(repo => {
    const revision = repo.held?.length ? 'left as it was' : repo.state === 'up-to-date' ? 'already up to date' : `${repo.from ?? 'unknown'} → ${repo.to ?? 'unknown'}`;
    const problem = repo.held?.length ? heldProblem(repo, repo.held.join(', ')) : repo.blockingFiles?.length ? (heldRefusal(repo) ?? 'local changes would be overwritten') : repo.error?.replace(/^\w+:\s*(?:Core|Workspace):\s*/i, '');
    return [`${repoLabel(repo)}: ${revision}${problem ? `; ${problem}` : ''}`,
      ...(repo.blockingFiles ?? []).map(file => `  ${JSON.stringify(file)}`),
      ...(repo.retained?.length ? ['  Kept local defaults:', ...repo.retained.map(file => `  ${JSON.stringify(file)}`)] : [])];
  });
  for (const step of pending) lines.push(`Pending: ${step.label} (${step.state})${step.reason ? ` — ${step.reason}` : ''}`);
  if (result?.restartRequired) lines.push('Restart to load updated code.');
  if (error) lines.push(error);
  return lines;
}

/** The notice for a finished Update that kept the workspace on its branch, or null for any other job. */
export function keptWorkspaceNotice(job) {
  if (job?.kind !== 'update' || job.state !== 'done') return null;
  const result = job.result, kept = result?.repositories?.find(repo => repo.state === 'failed' && repo.recoveryBlock);
  if (!kept) return null;
  // The server's sentence names the branch and why ("Branch x has uncommitted changes and was left in place"); its
  // recovery instruction after the semicolon stays in Details.
  const reason = (kept.error ?? '').replace(/^\w+:\s*(?:Core|Workspace):\s*/i, '').split('; ')[0].replace(/\.$/, '').trim();
  const deferred = result.steps?.some(step => step.id === 'workspace-build' && step.state === 'deferred');
  const message = [`${reason || 'Update left the workspace on its branch to keep local work'}.`, deferred ? 'Workspace plugins were not rebuilt.' : '']
    .filter(Boolean).join(' ');
  // The panel restarts by itself, and the notice is shown again after that restart: never ask for a manual one.
  return { title: 'Workspace stayed on its branch', message, details: updateDetails({ ...result, restartRequired: false }).join('\n') };
}

/** Shows the toast and adds the notice to Logs. Resolves the Logs entry, or null when it could not be added. */
function showNotice(notice, doc, origin) {
  toast({ id: UPDATE_NOTICE_ID, tone: 'warn', title: notice.title, message: notice.message,
    action: { label: 'Details', onClick: () => showErrorDialog({ title: notice.title, message: notice.message, details: notice.details }, { doc }) } }, doc);
  if (!origin) return Promise.resolve(null);
  return doc.defaultView.fetch(new URL('/api/activity', origin), { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source: 'panel', level: 'warn', text: `${notice.title}: ${notice.message}\n${notice.details}` }) })
    .then(response => response.ok ? response.json() : null).then(body => body?.entry ?? null).catch(() => null);
}

/** A held workspace stays unchanged until its files are reviewed. */
export function heldWorkspaceEntry(job) {
  if (job?.kind !== 'update' || job.state !== 'done') return null;
  const held = job.result?.repositories?.find(repo => repo.held?.length);
  return held ? `Workspace branch left as it was. Review the conflicting files in Update: ${held.held.join(', ')}.` : null;
}

const postHeld = (text, doc, origin) => doc.defaultView.fetch(new URL('/api/activity', origin), { method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ source: 'panel', level: 'warn', text }) }).then(response => response.ok ? response.json() : null).then(body => body?.entry ?? null).catch(() => null);
const announcedHeld = new WeakMap();
const sameFiles = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const expected = [...b].sort();
  return [...a].sort().every((file, i) => file === expected[i]);
};

export async function heldJobForReview(origin, review, doc = document) {
  const matches = job => job?.kind === 'update' && job.state === 'done'
    && job.result?.repositories?.some(repo => sameFiles(repo.held, review.files));
  try {
    const response = await fetch(new URL('/api/jobs', origin), { cache: 'no-store' });
    const body = response.ok ? await response.json() : {};
    const job = body.jobs?.findLast(matches);
    if (job) return job;
  } catch { /* The carried log remains available offline. */ }
  try {
    const carried = JSON.parse(doc.defaultView.sessionStorage.getItem(HELD_JOB_KEY) || 'null');
    if (carried && Date.now() - carried.at < CARRY_MS && matches(carried.job)) return carried.job;
  } catch { /* No matching held log was carried. */ }
  return null;
}
function showHeldNotice(job, doc, origin) {
  toast({ id: 'update-held', title: 'Update needs your choice', message: 'Your workspace files clash with the update.', tone: 'warn', timeoutMs: 0,
    action: { label: 'Details', onClick: () => { void import('./update-conflict-dialog.js').then(({ openUpdateConflict }) => openUpdateConflict(origin, { job, doc }))
      .catch(() => showErrorDialog({ title: 'Update changed', message: 'Run Update again to review the current files.' }, { doc })); } } }, doc);
}

/** Shows the notice for a finished Update job, and keeps it for the page that loads after the Update's restart. */
export function announceUpdateNotice(job, { doc = globalThis.document, origin = null } = {}) {
  const notice = keptWorkspaceNotice(job), held = heldWorkspaceEntry(job);
  if (held && doc) {
    const seen = announcedHeld.get(doc) ?? new Set(), key = `${job.instance ?? ''}:${job.id ?? ''}`;
    if (!seen.has(key)) {
      seen.add(key); announcedHeld.set(doc, seen);
      if (job.result?.restartRequired === true) {
        try { doc.defaultView.sessionStorage.setItem(CARRY_HELD_KEY, JSON.stringify({ at: Date.now(), text: held, job })); } catch { /* Logged now only. */ }
      }
      if (origin) {
        void postHeld(held, doc, origin); showHeldNotice(job, doc, origin);
        void readJobLog(origin, job).then(text => {
          try { doc.defaultView.sessionStorage.setItem(HELD_JOB_KEY, JSON.stringify({ at: Date.now(), job: { ...job, lines: text.split('\n') } })); } catch { /* The current job remains available in Jobs. */ }
        }).catch(() => {});
      }
    }
  }
  if (!notice || !doc) return null;
  if (job.result?.restartRequired === true) {
    try { doc.defaultView.sessionStorage.setItem(CARRY_KEY, JSON.stringify({ at: Date.now(), ...notice })); } catch { /* Shown now only. */ }
  }
  void showNotice(notice, doc, origin);
  return notice;
}

/**
 * After a restart: shows a notice the page kept before it, once. `onLogged` receives its Logs entry. A page loading out of
 * sight for a background swap shows it once in view: until then its storage is a copy and its toast would go unseen.
 */
export function showCarriedUpdateNotice(doc = globalThis.document, origin = null, { onLogged } = {}) {
  if (doc.prerendering) {
    doc.addEventListener('prerenderingchange', () => { showCarriedUpdateNotice(doc, origin, { onLogged }); }, { once: true });
    return null;
  }
  try {
    const storage = doc.defaultView.sessionStorage, raw = storage.getItem(CARRY_HELD_KEY);
    storage.removeItem(CARRY_HELD_KEY);
    const held = raw ? JSON.parse(raw) : null;
    if (origin && held && Date.now() - held.at < CARRY_MS && typeof held.text === 'string') {
      void postHeld(held.text, doc, origin).then(entry => { if (entry) onLogged?.(entry); });
      showHeldNotice(held.job ?? null, doc, origin);
    }
  } catch { /* Nothing carried. */ }
  let carried = null;
  try {
    const storage = doc.defaultView.sessionStorage, raw = storage.getItem(CARRY_KEY);
    storage.removeItem(CARRY_KEY);
    carried = raw ? JSON.parse(raw) : null;
  } catch { return null; }
  if (!carried || !(Date.now() - carried.at < CARRY_MS) || typeof carried.title !== 'string') return null;
  const notice = { title: carried.title, message: String(carried.message ?? ''), details: String(carried.details ?? '') };
  void showNotice(notice, doc, origin).then(entry => { if (entry) onLogged?.(entry); });
  return notice;
}
