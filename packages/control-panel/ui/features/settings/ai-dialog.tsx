import { useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { AppAiStorage } from '../../../src/agents-contract.ts';
import { Dialog } from '../../design-system/composites/index.ts';
import { AgentsSection } from '../plugins/agents/agents-section.tsx';
import { SavingSpinner } from '../plugins/plugin-settings.tsx';

export interface AiDialogRequest { projectId: string; storage: AppAiStorage; trigger: HTMLElement }

/** The plugin's own settings and keys, without leaving the app or writing its choices. */
export function AiDialog({ request, host, onClose }: { request: AiDialogRequest; host: HTMLElement; onClose(): void }) {
  const dialog = useRef<HTMLDialogElement>(null), title = useId();
  const [toolbar, setToolbar] = useState<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const element = dialog.current!;
    if (!element.open) element.showModal();
    return () => {
      if (element.open) element.close();
      const target = request.trigger.isConnected && request.trigger.getClientRects().length
        ? request.trigger : host.querySelector<HTMLElement>('[data-ai-settings]');
      target?.focus({ preventScroll: true });
    };
  }, [request, host]);
  return <dialog ref={dialog} className="ds-dialog ds-dialog-wide ds-dialog-top" data-ai-settings-dialog="" aria-labelledby={title}
    onCancel={event => { if (event.target === event.currentTarget) { event.preventDefault(); onClose(); } }}>
    <Dialog title="AI settings" titleId={title} scrollBody toolbar={<div className="ds-dialog-toolbar" ref={setToolbar} />} close={{ onClick: onClose }}>
      <div className="settings-config">
        <AgentsSection owner="bundled:agents" enabled initialStorage={request.storage} initialTab="settings" heading={(_action, tabs, saving) => toolbar && (tabs || saving)
          ? createPortal(<>{tabs ?? <span />}<SavingSpinner id={title} saving={saving} /></>, toolbar) : null} />
      </div>
    </Dialog>
  </dialog>;
}
