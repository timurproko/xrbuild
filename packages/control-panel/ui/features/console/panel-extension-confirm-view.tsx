import { Button } from '../../design-system/components/index.ts';
import { Dialog, DialogActions } from '../../design-system/composites/dialog.tsx';
import { drawInto } from '../../shared/draw.tsx';

export function mountConfirmation(dialog: HTMLDialogElement, { id, title, message, ok, cancel, danger }: {
  id: string; title: string; message: string; ok: string; cancel: string; danger: boolean;
}) {
  return drawInto(dialog, <Dialog title={title} titleId={`${id}-title`} close={{ attributes: { 'data-confirm-close': '' } }}
    description={message || undefined} descriptionAttributes={{ id: `${id}-message` }} form={{ method: 'dialog' }}
    actions={<DialogActions>
      <Button action data-confirm-cancel="" data-away-safe="">{cancel}</Button>
      <Button action className={danger ? 'danger-solid' : undefined} variant={danger ? undefined : 'primary'} data-confirm-ok="">{ok}</Button>
    </DialogActions>} />);
}
