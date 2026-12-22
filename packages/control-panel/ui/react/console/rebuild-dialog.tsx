// The markup of the host Rebuild and Update progress dialog. rebuild-dialog.js adopts these nodes by their data
// attributes and keeps their text, visibility and buttons current as the job runs.
import { iconSvg } from '../../design-system.js';
import { drawInto } from '../draw.tsx';

const svg = (name: Parameters<typeof iconSvg>[0]) => ({ __html: iconSvg(name) });

export function drawRebuildDialog(dialog: HTMLElement, idPrefix: string) {
  return drawInto(dialog, <>
    <div className="xrb-progress-status"><span className="xrb-progress-status-icon" data-xrb-rebuild-status="" data-state="running" aria-hidden="true">
      <span className="xrb-spinner xrb-spinner-accent xrb-progress-running"></span>
      <span className="xrb-progress-check" dangerouslySetInnerHTML={svg('check-circle')} />
      <span className="xrb-progress-error" dangerouslySetInnerHTML={svg('error-circle')} />
    </span><div><h3 id={`${idPrefix}-rebuilding-title`} data-xrb-rebuild-title="">Rebuilding</h3>
      <p id={`${idPrefix}-rebuilding-message`} className="muted" data-xrb-rebuild-message="" role="status">Starting update…</p></div>
      <button type="button" data-xrb-rebuild-x="" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-tooltip="Close (the job keeps running)" dangerouslySetInnerHTML={svg('close')} />
    </div>
    <div className="xrb-copy-block"><button type="button" className="xrb-icon-button xrb-copy-action" data-xrb-rebuild-copy="" aria-label="Copy job log" dangerouslySetInnerHTML={svg('copy')} />
      <pre className="log" data-xrb-rebuild-output="" aria-label="Build output">Waiting for build output…</pre></div>
    <div className="row ask-buttons is-building" data-xrb-rebuild-actions=""><label className="toggle"><input type="checkbox" data-xrb-rebuild-autoclose="" /> Autoclose on finish</label><span className="spacer"></span>
      <button type="button" className="action-button" data-xrb-rebuild-cancel="" disabled>Cancel</button>
      <button type="button" className="action-button" data-xrb-rebuild-retry="" hidden>Retry</button>
      <button type="button" className="action-button primary" data-xrb-rebuild-restart="" hidden>Restart</button>
      <button type="button" className="action-button primary" data-xrb-rebuild-close="" data-away-safe="">Close</button>
    </div>
  </>);
}
