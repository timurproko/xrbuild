import { drawInto } from './draw.tsx';
import { Glyph } from './design-system/index.ts';

export type HandsAdjustIcon = { icon?: string | null; glyph?: string | null };

/** The Hands adjustments dialog's frame: header, preset name and the slot its editors mount into. */
export function drawHandsAdjustFrame(dialog: HTMLElement, { icon, presetLabel }: { icon: HandsAdjustIcon; presetLabel: string }) {
  return drawInto(dialog, <>
    <div className="xrb-dialog-header hands-adjust-header">
      <span className="hands-adjust-icon" aria-hidden="true">{icon.icon ? <img src={icon.icon} alt="" /> : <Glyph symbol={icon.glyph || '🧩'} />}</span>
      <div className="hands-adjust-heading"><h3 id="hands-adjust-title">Hands</h3><p className="muted" data-hands-adjust-preset="">{presetLabel}</p></div>
      <span className="xrb-dialog-presets hands-adjust-presets"></span>
      <button type="button" className="xrb-dialog-close xrb-dialog-close-corner" aria-label="Close" data-app-icon="close"></button>
    </div>
    <div className="hands-adjust-body is-loading"><div id="hands-adjust-root"></div><span className="xrb-spinner xrb-spinner-accent hands-adjust-spinner" role="status" aria-label="Loading"></span></div>
  </>);
}
