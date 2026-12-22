import { drawInto } from './draw.tsx';

export function mountIconStudioDialog(dialog: HTMLElement) {
  return drawInto(dialog, <form method="dialog" className="studio">
    <div className="studio-head xrb-dialog-header xrb-dialog-header-compact">
      <h1 id="studio-title">Change icon</h1>
      <button value="cancel" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" title="Close" data-app-icon="close"></button>
    </div>
    <div className="studio-grid">
      <span className="label" id="studio-preview-label">Render preview</span>
      <span className="label studio-thumb-label">Thumbnail preview</span>
      <div className="studio-live" id="studio-live"><iframe id="studio-frame" title="Render preview"></iframe>
        <canvas id="studio-image" className="studio-image" width="512" height="512" aria-label="The chosen image, framed for the icon" hidden></canvas>
        <div id="studio-msg" className="studio-msg" hidden><span className="xrb-spinner xrb-spinner-accent" aria-hidden="true"></span><span className="text"></span>
          <button type="button" id="studio-play" className="primary" hidden>Play here</button>
          <button type="button" id="studio-pick" hidden>Choose PNG…</button><input type="file" id="studio-file" accept="image/png" hidden />
        </div>
      </div>
      <div className="studio-side">
        <div className="studio-thumb"><img id="studio-current" alt="Current icon on black" /></div>
        <div className="studio-actions">
          <button type="button" id="studio-pause" className="studio-action xrb-tool-button" hidden aria-pressed="false">
            <span className="pause-icon" data-app-icon="pause"></span><span className="play-icon" data-app-icon="play"></span><span className="studio-pause-label">Pause</span>
          </button>
          <button type="button" id="studio-take" className="studio-action xrb-tool-button" disabled><span data-app-icon="camera"></span> Take</button>
          <button type="button" id="studio-reset" className="studio-action xrb-tool-button" hidden><span data-app-icon="reset"></span> Reset</button>
          <button type="button" id="studio-clear" className="studio-action xrb-tool-button" hidden><span data-app-icon="trash"></span> Delete</button>
        </div>
        <p id="studio-hint" className="studio-hint xrb-supporting-text" hidden>Drag to turn · middle-drag to pan · right-drag or scroll to zoom</p>
      </div>
    </div>
  </form>);
}
