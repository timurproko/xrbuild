// The list the Update dialog shows before Update runs: per checkout with something to show, a heading and one row per
// incoming change.
import { CodeBlock, Item, ItemList, Notice } from '../../design-system/components/index.ts';
import { copyWithStatus } from '../../design-system/enhancers/job-log.js';
import { createRootMount } from '../../shared/mount.tsx';

export interface ChangeView {
  sha: string;
  name: string;
  body: string;
  /** The pull request number, or null when Git could name none. */
  pull: number | null;
  /** How long ago it merged, already worded. */
  ago: string;
}

export interface ChangeGroupView {
  key: string;
  label: string;
  changes: ChangeView[];
  /** Why this checkout's list is missing or stale: shown as a warning row above its changes. */
  warning?: string;
}

// Details folds like a job's output in Jobs, into the same inset block with its copy button, scrolling inside its own
// height. It is the fixed-text block rather than the log one: a log follows new output to its last line, and a
// description has to open at its first.
export function UpdateChanges({ groups }: { groups: ChangeGroupView[] }) {
  return <>{groups.map(group => <ItemList key={group.key} aria-label={`${group.label} changes`}>
    <h2 className="label">{group.label}{group.changes.length ? ` · ${group.changes.length} new` : ''}</h2>
    {group.warning ? <Notice tone="warn" message={group.warning} /> : null}
    {group.changes.map(change => <Item key={change.sha} tone={change.pull ? 'info' : 'neutral'} title={change.name}
      value={change.pull ? `#${change.pull}` : <span className="mono">{change.sha.slice(0, 7)}</span>}
      note={change.pull ? change.ago : 'No pull request found'}
      body={change.body ? <details><summary>Details</summary>
        <CodeBlock tabIndex={0} aria-label={`Details of ${change.name}`}
          copy={{ label: 'Copy details', onClick: event => void copyWithStatus(event.currentTarget, () => change.body) }}>{change.body}</CodeBlock>
      </details> : undefined} />)}
  </ItemList>)}</>;
}

export function drawUpdateChanges(host: HTMLElement) {
  const mount = createRootMount({ reactRoot: false });
  return {
    render: (groups: ChangeGroupView[]) => mount.show(host, <UpdateChanges groups={groups} />),
    dispose: () => mount.hide(),
  };
}
