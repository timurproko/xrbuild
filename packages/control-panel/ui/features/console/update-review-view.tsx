// The list the Update dialog shows before Update runs: per checkout, a heading and one row per incoming change.
import { Disclosure, Item, ItemList, Notice } from '../../design-system/components/index.ts';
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

export function UpdateChanges({ groups }: { groups: ChangeGroupView[] }) {
  return <>{groups.map(group => <ItemList key={group.key} aria-label={`${group.label} changes`}>
    <h2 className="label">{group.label}{group.changes.length ? ` · ${group.changes.length} new` : ''}</h2>
    {group.warning ? <Notice tone="warn" message={group.warning} /> : null}
    {group.changes.map(change => <Item key={change.sha} tone={change.pull ? 'info' : 'neutral'} title={change.name}
      value={change.pull ? `#${change.pull}` : <span className="mono">{change.sha.slice(0, 7)}</span>}
      note={change.pull ? change.ago : 'No pull request found'}
      body={change.body ? <Disclosure summary="Details"><p className="ds-dialog-description muted ds-update-change-notes">{change.body}</p></Disclosure> : undefined} />)}
    {!group.changes.length && !group.warning ? <Notice tone="neutral" message="No new changes." /> : null}
  </ItemList>)}</>;
}

export function drawUpdateChanges(host: HTMLElement) {
  const mount = createRootMount({ reactRoot: false });
  return {
    render: (groups: ChangeGroupView[]) => mount.show(host, <UpdateChanges groups={groups} />),
    dispose: () => mount.hide(),
  };
}
