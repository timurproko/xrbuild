// The markup of the host Rebuild and Update progress dialog. rebuild-dialog.ts adopts these nodes by their data
// attributes and keeps their text, visibility and buttons current as the job runs.
import { Notice } from '../../design-system/components/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { ProgressDialog, type AutocloseStorage, type ProgressParts } from '../../design-system/composites/index.ts';

const part = (name: string) => ({ [`data-ds-rebuild-${name}`]: '' });

export function drawRebuildDialog(dialog: HTMLElement, idPrefix: string, storage: AutocloseStorage = null) {
  const parts: ProgressParts = {
    status: part('status'), title: { id: `${idPrefix}-rebuilding-title`, ...part('title') }, message: { id: `${idPrefix}-rebuilding-message`, ...part('message') },
    close: part('x'), copy: part('copy'), output: part('output'), actions: part('actions'), autoclose: part('autoclose'),
    cancel: part('cancel'), retry: part('retry'), restart: part('restart'), dismiss: part('close'), changes: part('changes'), update: part('update'),
  };
  const notice = <Notice id={`${idPrefix}-rebuilding-warning`} hidden {...part('warning')} tone="err" message="" />;
  return drawInto(dialog, <ProgressDialog parts={parts} title="Rebuilding" message="Starting update…" notice={notice} output="Waiting for build output…" storage={storage} review />);
}
