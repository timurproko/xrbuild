import { drawInto } from '../../design-system/components/draw.tsx';
import { Glyph, Spinner } from '../../design-system/components/index.ts';
import { DialogHeader } from '../../design-system/composites/index.ts';
import type { HandsAdjustIcon } from './hands-adjust-dialog.tsx';

/** The Debug overlay dialog's frame, built like the Hands dialog's: header, the Overlay subheader and the settings slot. */
export function drawDebugOverlayFrame(dialog: HTMLElement, { icon }: { icon: HandsAdjustIcon }) {
  return drawInto(dialog, <>
    <DialogHeader className="debug-overlay-header" close={{ appIcon: true }}>
      <span className="debug-overlay-icon" aria-hidden="true">{icon.icon ? <img src={icon.icon} alt="" /> : <Glyph symbol={icon.glyph || '🧩'} />}</span>
      <div className="debug-overlay-heading"><h3 id="debug-overlay-dialog-title">Debug</h3><p className="muted">Overlay</p></div>
    </DialogHeader>
    <div className="debug-overlay-body is-loading"><div id="debug-overlay-dialog-root" className="ds-stack"></div><Spinner accent label="Loading" className="debug-overlay-spinner" /></div>
  </>);
}
