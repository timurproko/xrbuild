import { drawInto } from '../../design-system/components/draw.tsx';
import { Button, Spinner } from '../../design-system/components/index.ts';
import { Dialog } from '../../design-system/composites/index.ts';

export function mountIconStudioDialog(dialog: HTMLElement) {
  return drawInto(dialog, <Dialog customLayout form={{ method: 'dialog', className: 'studio' }} title="Change icon" titleTag="h1" titleId="studio-title" headerClassName="studio-head ds-dialog-header-compact"
    close={{ type: 'submit', appIcon: true, attributes: { value: 'cancel', title: 'Close' } }}>
    <div className="studio-grid">
      <span className="label" id="studio-preview-label">Render preview</span>
      <span className="label studio-thumb-label">Thumbnail preview</span>
      <div className="studio-live" id="studio-live"><iframe id="studio-frame" title="Render preview"></iframe>
        <canvas id="studio-image" className="studio-image" width="512" height="512" aria-label="The chosen image, framed for the icon" hidden></canvas>
        <div id="studio-msg" className="studio-msg" hidden><Spinner accent /><span className="text"></span>
          <button type="button" id="studio-play" className="primary" hidden>Play here</button>
          <button type="button" id="studio-pick" hidden>Choose PNG…</button><input type="file" id="studio-file" accept="image/png" hidden />
        </div>
      </div>
      <div className="studio-side">
        <div className="studio-thumb"><img id="studio-current" alt="Current icon on black" /></div>
        <div className="studio-actions">
          <Button variant="tool" id="studio-pause" className="studio-action" hidden aria-pressed="false">
            <span className="pause-icon" data-app-icon="pause"></span><span className="play-icon" data-app-icon="play"></span><span className="studio-pause-label">Pause</span>
          </Button>
          <Button variant="tool" id="studio-take" className="studio-action" disabled><span data-app-icon="camera"></span> Take</Button>
          <Button variant="tool" id="studio-reset" className="studio-action" hidden><span data-app-icon="reset"></span> Reset</Button>
          <Button variant="tool" id="studio-clear" className="studio-action" hidden><span data-app-icon="trash"></span> Delete</Button>
        </div>
        <p id="studio-hint" className="studio-hint ds-supporting-text" hidden>Drag to turn · middle-drag to pan · right-drag or scroll to zoom</p>
      </div>
    </div>
  </Dialog>);
}
