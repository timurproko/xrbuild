// The status header of the dialogs the panel's script modules build themselves (the setup checklists and Session closed),
// drawn by the same ProgressStatus the job dialogs use. The modules load this file themselves because Node tests import
// them and cannot read a .tsx file.
import { IconButton } from '../../design-system/components/index.ts';
import { Dependencies, DialogClose, DialogCornerActions, ProgressStatus, type DependenciesProps } from '../../design-system/composites/index.ts';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { drawInto } from '../../design-system/components/draw.tsx';

type SetupHeaderProps = { title: string; titleId: string; message: string; messageId: string; refresh: Record<string, string>; close: Record<string, string> };

/** A prerequisite checklist's header (title, message, Refresh and Close); `refresh` and `close` are the attributes its controller finds the buttons by. */
export function SetupHeader({ title, titleId, message, messageId, refresh, close }: SetupHeaderProps) {
  return <ProgressStatus as="header" className="ds-setup-dialog-header" icon="settings" title={title} titleAttributes={{ id: titleId }} message={message} messageAttributes={{ id: messageId }}>
    <DialogCornerActions>
      <IconButton icon="refresh" className="ds-dialog-close" label="Refresh" tooltip="Refresh" {...refresh} />
      <DialogClose corner={false} attributes={{ ...close, 'data-tooltip': 'Close' }} />
    </DialogCornerActions>
  </ProgressStatus>;
}

export function drawSetupHeader(slot: HTMLElement, props: SetupHeaderProps) {
  return drawInto(slot, <SetupHeader {...props} />);
}

/** Session closed's header: a muted power icon, the title and the panel's address. */
export function drawSessionClosedHeader(dialog: HTMLElement, title: string) {
  return drawInto(dialog, <ProgressStatus icon="power" muted title={title} titleAttributes={{ id: 'ds-session-closed-title' }} message="" messageAttributes={{ id: 'ds-session-closed-message', 'data-ds-session-closed-message': '' }} />);
}

/** The prerequisite checklist of Desktop setup in `slot`; the returned function draws it again with the newest status. */
export function drawDependencies(slot: HTMLElement) {
  const root = createRoot(slot);
  return (props: DependenciesProps) => flushSync(() => root.render(<Dependencies {...props} />));
}
