import { useState } from 'react';
import { Text } from '/design-system/components/index.ts';
import { UpdateConflictContent, type ConflictModel } from '/features/console/update-conflict-view.tsx';
import { definePage } from '../library.ts';

const files = ['projects/apps/room/src/loading.ts', 'projects/apps/room/test/loading.test.mjs'];
const backup = 'refs/xrb-update/backup/main-624a73b5e128';
const description = 'Core is up to date. Your copies of these workspace files and origin/main change the same lines, so Update left them as they are.';
const log = 'step fetch\nCore: already up to date.\nWorkspace: the listed files clash with origin/main.';

function Sample({ initial }: { initial: ConflictModel['mode'] }) {
  const [mode, setMode] = useState(initial);
  return <dialog open className="ds-dialog ds-update-conflict" style={{ position: 'static', margin: 0 }} aria-label={`${initial} Update conflict`}>
    <UpdateConflictContent model={{ files, mode, description: mode === 'done' ? 'Both files now match origin/main. Your copies were saved in Git first.' : description,
      log, backup, step: 'Saving your copies…' }} handlers={{ cancel: () => {}, update: () => setMode('done'),
      diff: async () => [{ kind: 'removed', text: 'const label = "Loading";' }, { kind: 'added', text: 'const label = "Preparing";' }] }} />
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
