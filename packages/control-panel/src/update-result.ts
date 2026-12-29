// Compact result text is separate from the detailed (full revision) job output.
import type { RepoOutcome } from './update.ts';
import type { FollowupStep } from './update-followup.ts';

const oneLine = (text: string, max = 220) => {
  const value = text.replace(/\s+/g, ' ').trim();
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
};
export const updateRepoLabel = (repo: RepoOutcome) => repo.roles.map(role => role === 'core' ? 'Core' : 'Workspace').join('/');

/** A workspace Update left on its branch to keep uncommitted work or unmerged commits: a notice, not a failed Update. */
export const keptOnBranch = (repo: RepoOutcome) => repo.state === 'failed' && !!repo.recoveryBlock;

/**
 * Follow-up that failed or was deferred, apart from the workspace plugin build a kept workspace defers: that workspace
 * is still on its own branch, so its plugins wait for a later Update instead of failing this one.
 */
export function unfinishedSteps(repositories: RepoOutcome[], steps: FollowupStep[]) {
  const kept = repositories.some(keptOnBranch);
  return steps.filter(step => step.state === 'failed' || step.state === 'deferred' && !(kept && step.id === 'workspace-build'));
}

const heldAdvice = (repo: RepoOutcome) => {
  const files = oneLine(repo.held!.join(', '), 120), origin = `origin/${repo.defaultBranch ?? 'main'}`;
  return repo.heldReason === 'unsaved' ? `moving it to ${origin} clashes with your unsaved edits in ${files}; save or undo that line`
    : repo.heldReason === 'commit' ? `a local commit clashes with ${origin} in ${files}; resolve that commit yourself`
    : `${origin} conflicts with it in ${files}; merge it into the branch yourself`;
};

export function compactUpdateResult(repositories: RepoOutcome[], steps: FollowupStep[], restartRequired: boolean) {
  const refused = repositories.filter(repo => repo.state === 'failed' && !keptOnBranch(repo));
  const pending = unfinishedSteps(repositories, steps);
  const changed = repositories.some(repo => repo.state === 'updated');
  let title = restartRequired ? 'Updated, restart needed' : changed ? 'Updated' : 'Already up to date';
  if (refused.length) {
    const successful = repositories.find(repo => repo.state === 'updated');
    title = successful && refused.length === 1
      ? `${updateRepoLabel(successful)} updated; ${updateRepoLabel(refused[0]!).toLowerCase()} needs attention` : 'Update needs attention';
  } else if (repositories.some(repo => repo.held?.length) && !pending.length) {
    const reason = repositories.find(repo => repo.held?.length)?.heldReason;
    const need = reason === 'unsaved' ? 'a save or undo' : reason === 'commit' ? 'a commit fix' : 'a merge';
    title = changed ? `Updated; workspace branch needs ${need}` : `Workspace branch needs ${need}`;
  } else if (pending.length) title = changed ? 'Updated; preparation needs attention' : 'Update needs attention';
  const repositoryLines = repositories.map(repo => {
    const revision = repo.held?.length ? `left as it is; ${heldAdvice(repo)}`
      : repo.state === 'up-to-date' ? 'already up to date'
      : `${repo.merged ? `merged origin/${repo.defaultBranch ?? 'main'} into ${repo.merged.branch}, ` : ''}${repo.from?.slice(0, 7) ?? 'unknown'} → ${repo.to?.slice(0, 7) ?? 'unknown'}`;
    const failure = (repo.error ?? 'See View job for recovery details').replace(/^(?:Check|Fetch|LFS|Pull|Dependencies|Rebuild):\s*(?:Core|Workspace):\s*/i, '').replace(/\.$/, '');
    const split = failure.lastIndexOf('; ');
    // Long path lists may be shortened; do not throw away the recovery instruction after them.
    const reason = repo.state !== 'failed' ? '' : `; ${split === -1 ? oneLine(failure, 280)
      : `${oneLine(failure.slice(0, split), 180)}; ${oneLine(failure.slice(split + 2), 160)}`}`;
    const kept = repo.retained?.length ? `; kept local ${oneLine(repo.retained.slice(0, 2).join(', '), 95)}${repo.retained.length > 2 ? ', …' : ''} (upstream defaults skipped)` : '';
    return `${updateRepoLabel(repo)}: ${revision}${reason}${kept}.`;
  });
  const actions: string[] = [];
  if (pending.length) actions.push(`Pending: ${oneLine([...new Set(pending.map(step => step.label))].join(', '), 85)}${refused.length ? '' : '; retry Update'}`);
  if (steps.some(step => step.state === 'pending-activation')) actions.push('Workspace plugins finish after restart');
  if (repositories.some(repo => repo.retained?.length)) actions.push('Inspect defaults: git show REV:PATH; explicitly adopt reviewed values (guidance in View job)');
  if (restartRequired) actions.push('Restart to load updated code');
  const nextAction = actions.length ? `${actions.join('; ')}.` : '';
  const summary = [...repositoryLines, ...(nextAction ? [nextAction] : [])].join('\n');
  return { title, repositoryLines, nextAction, summary };
}
