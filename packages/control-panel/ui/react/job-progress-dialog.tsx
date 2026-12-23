import { drawInto } from './draw.tsx';
import { Icon, IconButton } from './design-system/index.ts';

export function mountJobProgressDialog(dialog: HTMLElement) {
  return drawInto(dialog, <>
    <div className="xrb-progress-status"><span id="job-progress-status-icon" className="xrb-progress-status-icon" data-state="running" aria-hidden="true">
      <span className="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
      <Icon name="check-circle" className="xrb-progress-check" />
      <Icon name="error-circle" className="xrb-progress-error" />
    </span>
      <div><h3 id="job-progress-title">Building</h3>
        <p id="job-progress-message" className="muted" role="status">Starting build…</p></div>
      <button type="button" id="job-progress-x" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)"><Icon name="close" /></button>
    </div>
    <div className="xrb-copy-block"><IconButton icon="copy" id="job-progress-copy" className="xrb-copy-action" label="Copy job log" />
      <pre id="job-progress-output" className="log" aria-label="Build output">Waiting for output…</pre></div>
    <div id="job-progress-actions" className="row ask-buttons is-building"><label className="toggle"><input type="checkbox" id="job-progress-autoclose" /> Autoclose on finish</label><span className="spacer"></span>
      <button type="button" className="action-button" id="job-progress-retry" hidden>Retry</button>
      <button type="button" className="action-button primary" id="job-progress-restart" hidden>Restart</button>
      <button type="button" className="action-button" id="job-progress-cancel" disabled>Cancel</button>
      <button type="button" className="action-button primary" id="job-progress-close" data-away-safe="">Close</button>
    </div>
  </>);
}
