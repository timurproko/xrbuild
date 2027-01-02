import { CodeBlock } from '../../design-system/components/index.ts';
import { drawInto } from '../../design-system/components/draw.tsx';
import { Dialog, DialogActions, DialogDescription, DialogError } from '../../design-system/composites/index.ts';

export function mountAskDialog(dialog: HTMLElement) {
  dialog.classList.add('ds-dialog-small');
  return drawInto(dialog, <Dialog form={{ method: 'dialog' }} titleId="ask-title" close={{ appIcon: true, attributes: { id: 'ask-close', hidden: true } }}>
    <DialogDescription id="ask-message" />
    <a id="ask-link" target="_blank" rel="noopener noreferrer" hidden></a>
    <CodeBlock variant="log" id="ask-details" aria-label="Details" tabIndex={0} hidden />
    <label id="ask-field" hidden><span id="ask-input-label"></span><input id="ask-input" autoComplete="off" /><span id="ask-input-hint" className="ds-help" hidden></span><DialogError as="span" id="ask-input-error" hidden /></label>
    <DialogActions id="ask-actions">
      <button type="button" id="ask-cancel" className="action-button">Cancel</button>
      <button type="submit" id="ask-ok" className="action-button primary">OK</button>
    </DialogActions>
  </Dialog>);
}
