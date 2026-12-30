// What an Update would bring, read with Git alone before anything is applied: per checkout, the first-parent commits origin's
// default branch has and HEAD lacks, each named by its pull request. The read fetches only origin's default branch into
// refs/remotes/origin (what the Update's own fetch step does) plus pull request heads' objects; it never moves a branch,
// the index, the working files, LFS files or an update marker.
import fs from 'node:fs/promises';
import path from 'node:path';
import { JobCancelled } from './jobs.ts';
import { CORE_MARKER, WORKSPACE_MARKER, samePath, type GitRunner, type RepoRole } from './update.ts';

export interface IncomingChange {
  sha: string;
  /** The squash commit's subject: the pull request's title, without a trailing `(#N)`. */
  name: string;
  /** The squash commit's body: the pull request's description. */
  body: string;
  /** Commit date, ISO 8601. */
  at: string;
  /** The pull request that brought the commit, or null when Git can name none. */
  pull: number | null;
}

export interface IncomingRepo {
  role: RepoRole;
  /** Every role this checkout serves: a workspace that is the core checkout is one entry for both. */
  roles: RepoRole[];
  state: 'ok' | 'failed';
  error: string | null;
  defaultBranch: string | null;
  /** The fetched origin tip this list was read up to: the commit Update is pinned to. */
  tip: string | null;
  /** Newest first. */
  changes: IncomingChange[];
  /** An earlier update moved this checkout but did not finish its setup and rebuild: Update finishes it even with nothing new. */
  unfinished: boolean;
}

export interface IncomingRead { checkedMs: number; repositories: IncomingRepo[] }

/** Proven numbers by checkout and commit, so a proof runs once. A null is a commit no pull request head matched. */
export type PullNumbers = Map<string, number | null>;

export interface IncomingDeps {
  git: GitRunner;
  signal?: AbortSignal;
  numbers: PullNumbers;
  /** Pull request heads tried at most this many per checkout; defaults to the 400 newest. */
  maxHeads?: number;
  now?: () => number;
}

const SHA = /^[0-9a-f]{40,64}$/;
const HEAD_BATCH = 40;
const PROOF_BUDGET_MS = 60_000;
const SUBJECT_NUMBER = /\s*\(#(\d+)\)\s*$/;
const MERGE_SUBJECT = /^Merge pull request #(\d+) from /;

/** Pull request number and display texts of one commit message, when the message itself names the pull request. */
export function describeCommit(subject: string, body: string): { name: string; body: string; pull: number | null } {
  const merge = MERGE_SUBJECT.exec(subject);
  if (merge) {
    const [title = '', ...rest] = body.trim().split('\n');
    return { name: title.trim() || subject, body: rest.join('\n').trim(), pull: Number(merge[1]) };
  }
  const squash = SUBJECT_NUMBER.exec(subject);
  return { name: subject.replace(SUBJECT_NUMBER, ''), body: body.trim(), pull: squash ? Number(squash[1]) : null };
}

interface Commit { sha: string; parent: string; tree: string; at: string; subject: string; body: string }

const lines = (text: string) => text.split('\n').map(line => line.trim()).filter(Boolean);

async function readCheckout(dir: string, role: RepoRole, roles: RepoRole[], deps: IncomingDeps): Promise<IncomingRepo> {
  const { numbers, signal } = deps;
  const now = deps.now ?? Date.now;
  const failed = (error: string, extra: Partial<IncomingRepo> = {}): IncomingRepo => ({ role, roles, state: 'failed', error, defaultBranch: null, tip: null, changes: [], unfinished: false, ...extra });
  const run = (args: string[], opts: { raw?: boolean; input?: string } = {}) => deps.git(args, dir, { ...opts, signal, env: { GIT_OPTIONAL_LOCKS: '0' } });

  const head = await run(['rev-parse', '--verify', 'HEAD^{commit}']);
  if (head.code !== 0 || !SHA.test(head.output.trim())) return failed('This checkout is not a readable Git clone.');
  const advertised = await run(['ls-remote', '--symref', 'origin', 'HEAD', 'refs/heads/*']);
  if (advertised.code !== 0) return failed('Origin did not answer.');
  const defaults = [...advertised.output.matchAll(/^ref: refs\/heads\/(.+)\tHEAD\r?$/gm)].map(match => match[1]!);
  const branch = defaults.length === 1 ? defaults[0]! : null;
  if (!branch || (await run(['check-ref-format', `refs/heads/${branch}`])).code !== 0) return failed('Origin has no unambiguous default branch.');
  const fetched = await run(['fetch', '--no-tags', '--no-recurse-submodules', 'origin', `refs/heads/${branch}:refs/remotes/origin/${branch}`]);
  if (fetched.code !== 0) return failed('Origin did not answer.', { defaultBranch: branch });
  const tip = (await run(['rev-parse', '--verify', `refs/remotes/origin/${branch}^{commit}`])).output.trim();
  if (!SHA.test(tip)) return failed('Could not read the fetched commit.', { defaultBranch: branch });
  const marker = path.resolve(dir, (await run(['rev-parse', '--git-path', role === 'core' ? CORE_MARKER : WORKSPACE_MARKER])).output.trim());
  const unfinished = await fs.stat(marker).then(() => true, () => false);
  const repo = (changes: IncomingChange[]): IncomingRepo => ({ role, roles, state: 'ok', error: null, defaultBranch: branch, tip, changes, unfinished });
  if (tip === head.output.trim()) return repo([]);

  const log = await run(['log', '--first-parent', '--format=%H%x1f%P%x1f%T%x1f%cI%x1f%s%x1f%b%x1e', `HEAD..${tip}`], { raw: true });
  if (log.code !== 0) return failed('Could not read the incoming history.', { defaultBranch: branch, tip });
  const commits: Commit[] = log.output.split('\x1e').map(record => record.replace(/^\n/, '')).filter(record => record.trim()).map(record => {
    const [sha = '', parents = '', tree = '', at = '', subject = '', body = ''] = record.split('\x1f');
    return { sha, parent: parents.split(' ')[0] ?? '', tree, at, subject, body };
  });

  const key = (commit: Commit) => `${dir}\0${commit.sha}`;
  const described = new Map(commits.map(commit => [commit.sha, describeCommit(commit.subject, commit.body)]));
  const unresolved: Commit[] = [];
  for (const commit of commits) {
    const found = described.get(commit.sha)!.pull;
    if (found !== null) numbers.set(key(commit), found);
    else if (!numbers.has(key(commit)) && commit.parent && SHA.test(commit.tree)) unresolved.push(commit);
  }
  if (unresolved.length) await proveNumbers(unresolved, new Set(commits.flatMap(commit => described.get(commit.sha)!.pull ?? [])), key, run, deps, now);

  return repo(commits.map(commit => {
    const text = described.get(commit.sha)!;
    return { sha: commit.sha, name: text.name, body: text.body, at: commit.at, pull: numbers.get(key(commit)) ?? null };
  }));
}

/**
 * Names the squash commits whose message carries no number: a pull request's head merged onto the commit's parent gives
 * the commit's own tree. Heads of open pull requests (they have a `/merge` ref) are skipped; the rest are tried newest first.
 */
async function proveNumbers(unresolved: Commit[], taken: Set<number>, key: (commit: Commit) => string,
  run: (args: string[], opts?: { raw?: boolean; input?: string }) => Promise<{ code: number; output: string }>, deps: IncomingDeps, now: () => number): Promise<void> {
  const listed = await run(['ls-remote', 'origin', 'refs/pull/*/head', 'refs/pull/*/merge']);
  if (listed.code !== 0) return;
  const heads = new Map<number, string>(), open = new Set<number>();
  for (const entry of lines(listed.output)) {
    const match = /^([0-9a-f]{40,64})\trefs\/pull\/(\d+)\/(head|merge)$/.exec(entry);
    if (!match) continue;
    if (match[3] === 'head') heads.set(Number(match[2]), match[1]!); else open.add(Number(match[2]));
  }
  const candidates = [...heads.keys()].filter(number => !open.has(number) && !taken.has(number)).sort((a, b) => b - a).slice(0, deps.maxHeads ?? 400);
  const started = now();
  const left = new Set(unresolved);
  for (let at = 0; at < candidates.length && left.size && now() - started < PROOF_BUDGET_MS; at += HEAD_BATCH) {
    const batch = candidates.slice(at, at + HEAD_BATCH);
    // No FETCH_HEAD and no ref: only the objects the proof reads arrive.
    const fetched = await run(['fetch', '--no-tags', '--no-recurse-submodules', '--no-write-fetch-head', 'origin', ...batch.map(number => `refs/pull/${number}/head`)]);
    if (fetched.code !== 0) return;
    const present = await run(['cat-file', '--batch-check=%(objectname) %(objecttype)'], { input: `${batch.map(number => heads.get(number)).join('\n')}\n` });
    const have = new Set(lines(present.output).filter(line => line.endsWith(' commit')).map(line => line.split(' ')[0]!));
    const usable = batch.filter(number => have.has(heads.get(number)!));
    if (!usable.length) continue;
    // A pull request's head predates the squash that landed it; a later head cannot be its source.
    const dates = new Map(lines((await run(['log', '--no-walk=unsorted', '--format=%H %ct', ...usable.map(number => heads.get(number)!)])).output)
      .map(line => { const [sha = '', date = '0'] = line.split(' '); return [sha, Number(date)] as const; }));
    const pairs: Array<{ commit: Commit; number: number }> = [];
    for (const commit of left) for (const number of usable) if ((dates.get(heads.get(number)!) ?? 0) <= Date.parse(commit.at) / 1000 + 60) pairs.push({ commit, number });
    if (!pairs.length) continue;
    const proof = await run(['merge-tree', '--write-tree', '--name-only', '--no-messages', '--stdin'], { raw: true,
      input: `${pairs.map(pair => `${pair.commit.parent} ${heads.get(pair.number)}`).join('\n')}\n` });
    if (proof.code !== 0) continue;
    // Each answer is `<1 if clean>\0<tree>\0` plus conflicted names, ended by an empty field.
    const answers = proof.output.split('\0\0');
    pairs.forEach((pair, index) => {
      const [clean, tree] = (answers[index] ?? '').split('\0');
      if (clean === '1' && tree === pair.commit.tree && left.delete(pair.commit)) deps.numbers.set(key(pair.commit), pair.number);
    });
  }
  // A commit left unnamed after a complete try stays unnamed; an interrupted try (a failed fetch) is tried again next read.
  if (candidates.length === 0 || now() - started < PROOF_BUDGET_MS) for (const commit of left) if (!deps.numbers.has(key(commit))) deps.numbers.set(key(commit), null);
}

/** Reads every checkout an Update would change, Core first. One checkout failing never hides the other. */
export async function readIncoming(core: string, workspace: string, deps: IncomingDeps): Promise<IncomingRead> {
  const identical = await samePath(core, workspace);
  const targets: Array<{ role: RepoRole; roles: RepoRole[]; dir: string }> = [{ role: 'core', roles: identical ? ['core', 'workspace'] : ['core'], dir: core }];
  if (!identical) targets.push({ role: 'workspace', roles: ['workspace'], dir: workspace });
  const repositories: IncomingRepo[] = [];
  for (const target of targets) {
    try { repositories.push(await readCheckout(target.dir, target.role, target.roles, deps)); }
    catch (error) {
      if (error instanceof JobCancelled || deps.signal?.aborted) throw error;
      repositories.push({ role: target.role, roles: target.roles, state: 'failed', error: 'Could not read this checkout.', defaultBranch: null, tip: null, changes: [], unfinished: false });
    }
  }
  return { checkedMs: (deps.now ?? Date.now)(), repositories };
}
