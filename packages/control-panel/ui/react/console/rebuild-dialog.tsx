// The markup of the host Rebuild and Update progress dialog. rebuild-dialog.js adopts these nodes by their data
// attributes and keeps their text, visibility and buttons current as the job runs.
import { Icon, IconButton } from '../design-system/index.ts';
import { drawInto } from '../draw.tsx';

export function drawRebuildDialog(dialog: HTMLElement, idPrefix: string) {
  return drawInto(dialog, <>
    <div className="xrb-progress-status"><span className="xrb-progress-status-icon" data-xrb-rebuild-status="" data-state="running" aria-hidden="true">
      <span className="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
      <Icon name="check-circle" className="xrb-progress-check" />
      <Icon name="error-circle" className="xrb-progress-error" />
    </span><div><h3 id={`${idPrefix}-rebuilding-title`} data-xrb-rebuild-title="">Rebuilding</h3>
      <p id={`${idPrefix}-rebuilding-message`} className="muted" data-xrb-rebuild-message="" role="status">Starting update…</p></div>
      <button type="button" data-xrb-rebuild-x="" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)"><Icon name="close" /></button>
    </div>
    <div className="xrb-copy-block"><IconButton icon="copy" className="xrb-copy-action" data-xrb-rebuild-copy="" label="Copy job log" />
      <pre className="log" data-xrb-rebuild-output="" aria-label="Build output">Waiting for build output…</pre></div>
    <div className="row ask-buttons is-building" data-xrb-rebuild-actions=""><label className="toggle"><input type="checkbox" data-xrb-rebuild-autoclose="" /> Autoclose on finish</label><span className="spacer"></span>
      <button type="button" className="action-button" data-xrb-rebuild-cancel="" disabled>Cancel</button>
      <button type="button" className="action-button" data-xrb-rebuild-retry="" hidden>Retry</button>
      <button type="button" className="action-button primary" data-xrb-rebuild-restart="" hidden>Restart</button>
      <button type="button" className="action-button primary" data-xrb-rebuild-close="" data-away-safe="">Close</button>
    </div>
  </>);
}
