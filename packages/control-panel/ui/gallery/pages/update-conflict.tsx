import { useState } from 'react';
import { Text } from '/design-system/components/index.ts';
import { UpdateConflictContent, type ConflictLine, type ConflictModel } from '/features/console/update-conflict-view.tsx';
import { definePage } from '../library.ts';

const files = ['projects/apps/ascendis/src/loading.ts', 'projects/apps/ascendis/test/loading.test.mjs'];
const backup = 'refs/xrb-update/backup/main-624a73b5e128';
const description = 'Core is up to date. Your copies of these workspace files and origin/main change the same lines, so Update left them as they are.';
const log = ['step fetch', '> git ls-remote --symref origin HEAD refs/heads/*', '> git fetch --no-tags --no-recurse-submodules origin refs/heads/main:refs/remotes/origin/main',
  'Core: nothing to pull after fresh fetch of origin/main.', `Workspace: main left as it is: origin/main changes the same lines as your copies of "${files[0]}", "${files[1]}".`,
  'Workspace plugins: deferred - workspace files need your choice.'].join('\n');
const diff: ConflictLine[] = [
  { kind: 'hunk', text: '@@ -43,4 +43,5 @@ export const warmShots' },
  { kind: 'context', text: "export const HAND_PREPARING_PREFIX = 'Preparing hand tracking';" },
  { kind: 'removed', text: "export const HAND_PREPARING_TEXT = 'Preparing hand tracking…';" },
  { kind: 'removed', text: 'export const HAND_PREPARING_LIMIT_SECONDS = 360;' },
  { kind: 'added', text: 'export const handPreparingLine = (seconds: number) => `${HAND_PREPARING_PREFIX} (${clock(seconds)})…`;' },
  { kind: 'added', text: 'export const HAND_PREPARING_STALE_SECONDS = 30;' },
  { kind: 'added', text: 'export const HAND_FILL_SECONDS = 90;' },
  { kind: 'context', text: '/** Each tick is one completed asset or one complete rendered frame, not elapsed time. */' },
];

function Sample({ initial }: { initial: ConflictModel['mode'] }) {
  const [mode, setMode] = useState(initial);
  return <dialog open className="ds-dialog ds-update-conflict" style={{ position: 'static', margin: 0 }} aria-label={`${initial} Update conflict`}>
    <UpdateConflictContent model={{ files, mode, description: mode === 'done' ? 'Both files now match origin/main. Your copies were saved in Git first.' : description,
      log, backup, incoming: 'origin/main', step: 'Saving your copies in Git…' }} handlers={{ cancel: () => {}, update: () => setMode('done'),
      diff: async () => diff }} />
  </dialog>;
}

export default definePage({
  description: 'A held Update lists files, shows one diff or the full log, and saves copies before applying the update.',
  usedIn: 'Update',
  variants: [
    { label: 'Held', wide: true, plain: true, node: <Sample initial="held" /> },
    { label: 'Updating', wide: true, plain: true, node: <Sample initial="busy" /> },
    { label: 'Updated', wide: true, plain: true, node: <Sample initial="done" /> },
  ],
  usage: {
    import: "import { UpdateConflictContent } from '/features/console/update-conflict-view.tsx';",
    code: '<dialog className="ds-dialog ds-update-conflict"><UpdateConflictContent model={model} handlers={handlers} /></dialog>',
    live: <Text variant="help" as="p">The samples use local example data; no Update runs.</Text>,
  },
});
