import { drawInto } from './draw.tsx';

export function mountAskDialog(dialog: HTMLElement) {
  return drawInto(dialog, <form method="dialog">
    <div className="xrb-dialog-header"><h3 id="ask-title"></h3><button type="button" id="ask-close" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-app-icon="close" hidden></button></div>
    <p id="ask-message" className="muted"></p>
    <a id="ask-link" target="_blank" rel="noopener noreferrer" hidden></a>
    <label id="ask-field" hidden><span id="ask-input-label"></span><input id="ask-input" autoComplete="off" /><span id="ask-input-hint" className="xrb-help" hidden></span><span id="ask-input-error" className="xrb-help field-error" hidden></span></label>
    <div id="ask-actions" className="row ask-buttons"><span className="spacer"></span>
      <button type="button" id="ask-cancel" className="action-button">Cancel</button>
      <button type="submit" id="ask-ok" className="action-button primary">OK</button>
    </div>
  </form>);
}
