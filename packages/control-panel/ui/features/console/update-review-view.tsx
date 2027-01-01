// The list the Update dialog shows before Update runs: per checkout with something to show, a heading and one row per
// incoming change.
import { CodeBlock, Count, Disclosure, Item, ItemList, Notice } from '../../design-system/components/index.ts';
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

// Each change is a Jobs row: its pull request number, then its name, in the title, and Details and how long ago it merged
// share the second, the time at the right edge in the Jobs time style (an output list's `job-time`); a change without
// Details keeps the time alone on that line. Details folds like a job's output, into the same inset block with its copy
// button, scrolling inside its own height. It is the fixed-text block rather than the log one: a log follows new output
// to its last line, and a description has to open at its first.
export function UpdateChanges({ groups }: { groups: ChangeGroupView[] }) {
  return <>{groups.map(group => <ItemList output key={group.key} aria-label={`${group.label} changes`}>
    <h2 className="label">{group.label}{group.changes.length ? <>{' '}<Count>{group.changes.length}</Count>
      <span className="ds-visually-hidden"> new change{group.changes.length === 1 ? '' : 's'}</span></> : null}</h2>
    {group.warning ? <Notice tone="warn" message={group.warning} /> : null}
    {group.changes.map(change => {
      const time = <span className="job-time">{change.pull ? change.ago : 'No pull request found'}</span>;
      return <Item key={change.sha} tone={change.pull ? 'info' : 'neutral'} title={change.pull ? `#${change.pull} ${change.name}` : change.name}
        body={change.body ? <Disclosure summary={<>Details{time}</>}>
          <CodeBlock tabIndex={0} aria-label={`Details of ${change.name}`}
            copy={{ label: 'Copy details', onClick: event => void copyWithStatus(event.currentTarget, () => change.body) }}>{change.body}</CodeBlock>
        </Disclosure> : time} />;
    })}
  </ItemList>)}</>;
}

export function drawUpdateChanges(host: HTMLElement) {
  const mount = createRootMount({ reactRoot: false });
  return {
    render: (groups: ChangeGroupView[]) => mount.show(host, <UpdateChanges groups={groups} />),
    dispose: () => mount.hide(),
  };
}
