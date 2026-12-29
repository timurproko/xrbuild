// Local commits that a squash-merged pull request already carries upstream. After such a merge the branch and origin's default
// have commits on both sides although nothing of the local work is missing there: Update proves that with Git alone and moves
// the branch to the fetched commit instead of refusing or merging the same lines twice. Nothing here writes a ref or the
// working copy; the recoverable checkout in update-checkout.ts moves the branch and writes the backup ref.
import fs from 'node:fs/promises';
import path from 'node:path';
import { commands } from './update-checkout.ts';
import type { GitRunner } from './update.ts';

/** How far Update goes for local commits outside a merged pull request. */
export type Reach = 'merged-only' | 'carry' | 'full';

export interface LocalCommit { sha: string; subject: string }
export type Adoption =
  | { kind: 'none' }
  | { kind: 'refused'; leftovers: LocalCommit[]; prs: string[] }
  | { kind: 'hold'; files: string[]; commit: LocalCommit; prs: string[] }
  | { kind: 'adopt'; landing: string; prs: string[]; adopted: number; carried: number };

export interface AdoptInput { dir: string; git: GitRunner; before: string; target: string; reach: Reach; line: (text: string) => void }

const SHA = /^[0-9a-f]{40,64}$/;
/** Newest merged-looking pull request heads fetched for squash subjects without `(#N)`; the incoming history itself is never cut short. */
const UNNUMBERED_PULLS = 20;

export async function adoptMergedWork(input: AdoptInput): Promise<Adoption> {
  const { dir, before, target, line } = input;
  const { run } = commands(dir, input.git);
  const lines = (text: string) => text.split('\n').map(item => item.trim()).filter(Boolean);
  const list = async (args: string[]) => { const result = await run(args); if (result.code) throw new Error(`git ${args[0]} failed`); return lines(result.output); };

  const local = await list(['rev-list', '--no-merges', before, '--not', target]);
  if (!local.length) return { kind: 'none' };
  // One pass reads each incoming squash's tree too: the proof below compares against it.
  const incoming = (await list(['log', '--first-parent', '--format=%H%x09%T%x09%s', `${before}..${target}`]))
    .map(entry => { const [sha = '', tree = '', ...subject] = entry.split('\t'); return { sha, tree, pull: /\(#(\d+)\)\s*$/.exec(subject.join('\t'))?.[1] }; });

  // Heads of pull requests that are open have a `/merge` ref; merged ones keep only their head.
  const heads = new Map<string, string>(), mergeRefs = new Set<string>();
  const advertised = await run(['ls-remote', 'origin', 'refs/pull/*/head', 'refs/pull/*/merge']);
  if (advertised.code) line('Could not list origin pull requests; looking only at local history.');
  else for (const entry of lines(advertised.output)) {
    const match = /^([0-9a-f]{40,64})\trefs\/pull\/(\d+)\/(head|merge)$/.exec(entry);
    if (match) (match[3] === 'head' ? heads.set(match[2]!, match[1]!) : mergeRefs.add(match[2]!));
  }
  const numbered = new Set(incoming.flatMap(commit => commit.pull && heads.has(commit.pull) ? [commit.pull] : []));
  const unnumbered = [...heads.keys()].filter(number => !mergeRefs.has(number) && !numbered.has(number)).sort((a, b) => Number(b) - Number(a)).slice(0, UNNUMBERED_PULLS);
  const wanted = [...numbered, ...unnumbered];
  // What the fetch actually brought, per pull request: the advertised head may have moved since it was listed, and the proof must use the one fetched.
  const fetchedHeads = new Map<string, string>();
  if (wanted.length) {
    const fetched = await run(['fetch', '--no-tags', '--no-recurse-submodules', 'origin', ...wanted.map(number => `refs/pull/${number}/head`)]);
    if (fetched.code) line('Could not fetch origin pull request heads; looking only at local history.');
    else {
      const file = path.resolve(dir, (await run(['rev-parse', '--git-path', 'FETCH_HEAD'])).output.trim());
      for (const entry of (await fs.readFile(file, 'utf8').catch(() => '')).split('\n')) {
        const match = /^([0-9a-f]{40,64})\t.*refs\/pull\/(\d+)\/head/.exec(entry);
        if (match) fetchedHeads.set(match[2]!, match[1]!);
      }
    }
  }

  const proven: Array<{ number: string; head: string }> = [];
  for (const number of wanted) {
    const head = fetchedHeads.get(number);
    if (!head || (await run(['cat-file', '-e', `${head}^{commit}`])).code) continue;
    // A head that holds none of the local commits cannot be the pull request of this work.
    const missing = await run(['rev-list', '--no-merges', before, '--not', target, head]);
    if (missing.code || lines(missing.output).length === local.length) continue;
    const squashes = incoming.filter(commit => commit.pull === number || !commit.pull && !numbered.has(number));
    for (const squash of squashes) {
      const rebuilt = await run(['merge-tree', '--write-tree', `${squash.sha}^1`, head]);
      if (rebuilt.code === 0 && SHA.test(squash.tree) && lines(rebuilt.output)[0] === squash.tree) { proven.push({ number, head }); break; }
    }
  }
  const prs = proven.map(item => `#${item.number}`);

  if (!proven.length) {
    // No pull request: the local commits still add nothing when merging them into the fetched commit changes nothing.
    const merged = await run(['merge-tree', '--write-tree', before, target]);
    const tree = (await run(['rev-parse', `${target}^{tree}`])).output.trim();
    return merged.code === 0 && lines(merged.output)[0] === tree
      ? { kind: 'adopt', landing: target, prs: [], adopted: local.length, carried: 0 } : { kind: 'none' };
  }

  const tips = proven.map(item => item.head);
  const leftovers = await list(['rev-list', '--reverse', '--topo-order', '--no-merges', before, '--not', target, ...tips]);
  // A merge made after the pull request head can hold a manual resolution found nowhere else; it is never silently dropped.
  const merges = await list(['rev-list', '--reverse', '--topo-order', '--merges', before, '--not', target, ...tips]);
  const describe = async (sha: string): Promise<LocalCommit> => ({ sha, subject: (await run(['log', '-1', '--format=%s', sha])).output.trim() });
  if (merges.length) return { kind: 'refused', leftovers: await Promise.all([...merges, ...leftovers].map(describe)), prs };
  if (!leftovers.length) return { kind: 'adopt', landing: target, prs, adopted: local.length, carried: 0 };
  if (input.reach === 'merged-only') return { kind: 'refused', leftovers: await Promise.all(leftovers.map(describe)), prs };

  // Carry: replay each commit the pull request lacks on top of the fetched commit, object by object.
  const ident = await run(['var', 'GIT_COMMITTER_IDENT']);
  const fallback = ident.code === 0 ? {} : { GIT_COMMITTER_NAME: 'XR Build Update', GIT_COMMITTER_EMAIL: 'update@xrbuild.invalid' };
  let tip = target, replayed = 0;
  for (const sha of leftovers) {
    const parent = (await run(['rev-parse', `${sha}^`])).output.trim();
    const replay = await run(['-c', 'core.quotepath=off', 'merge-tree', '--write-tree', '--name-only', '--no-messages', `--merge-base=${parent}`, tip, sha]);
    if (replay.code === 1) return { kind: 'hold', files: lines(replay.output).slice(1), commit: await describe(sha), prs };
    const tree = lines(replay.output)[0] ?? '';
    if (replay.code || !SHA.test(tree)) throw new Error('Git could not replay a local commit onto the fetched commit.');
    if ((await run(['rev-parse', `${tip}^{tree}`])).output.trim() === tree) continue;
    const meta = lines((await run(['log', '-1', '--format=%an%n%ae%n%aI', sha])).output);
    const message = (await run(['log', '-1', '--format=%B', sha])).output.replace(/\s+$/, '');
    const made = await input.git(['commit-tree', tree, '-p', tip, '-m', message], dir, { raw: true,
      env: { GIT_OPTIONAL_LOCKS: '0', ...fallback, GIT_AUTHOR_NAME: meta[0] ?? '', GIT_AUTHOR_EMAIL: meta[1] ?? '', GIT_AUTHOR_DATE: meta[2] ?? '' } });
    if (made.code || !SHA.test(made.output.trim())) throw new Error('Git could not record a replayed commit.');
    tip = made.output.trim(); replayed++;
  }
  return { kind: 'adopt', landing: tip, prs, adopted: local.length - replayed, carried: replayed };
}
