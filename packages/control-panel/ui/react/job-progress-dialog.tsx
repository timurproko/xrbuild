import { drawInto } from './draw.tsx';

export function mountJobProgressDialog(dialog: HTMLElement) {
  return drawInto(dialog, <>
    <div className="xrb-progress-status"><span id="job-progress-status-icon" className="xrb-progress-status-icon" data-state="running" aria-hidden="true">
      <span className="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
      <span className="xrb-progress-check" data-app-icon="check-circle"></span>
      <span className="xrb-progress-error" data-app-icon="error-circle"></span>
    </span>
      <div><h3 id="job-progress-title">Building package</h3>
        <p id="job-progress-message" className="muted" role="status">Starting build…</p></div>
      <button type="button" id="job-progress-x" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)" data-app-icon="close"></button>
    </div>
    <div className="xrb-copy-block"><button type="button" id="job-progress-copy" className="xrb-icon-button xrb-copy-action" aria-label="Copy job log"><span data-app-icon="copy"></span></button>
      <pre id="job-progress-output" className="log" aria-label="Build output">Waiting for output…</pre></div>
    <div id="job-progress-actions" className="row ask-buttons is-building"><label className="toggle"><input type="checkbox" id="job-progress-autoclose" /> Autoclose on finish</label><span className="spacer"></span>
      <button type="button" className="action-button" id="job-progress-retry" hidden>Retry</button>
      <button type="button" className="action-button primary" id="job-progress-restart" hidden>Restart</button>
      <button type="button" className="action-button" id="job-progress-cancel" disabled>Cancel</button>
      <button type="button" className="action-button primary" id="job-progress-close" data-away-safe="">Close</button>
    </div>
  </>);
}
