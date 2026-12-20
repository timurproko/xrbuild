// The Layers tab's frame: the shared Add layer picker, the empty notes and the three sections' roots (Smoothing, Constraints, hand mesh). hands-layers.js
// mounts the sections into the roots; the Hands page and the Hands dialog on the Apps page both draw this.
import type { ReactNode } from 'react';
import { drawInto } from '../draw.tsx';

export function LayersFrame(): ReactNode {
  return (
    <>
      <div id="hands-post-empty" className="empty-note">No plugins installed.</div>
      <div className="dropdown" id="hands-layer-picker" data-placeholder="Add layer" data-default="Add layer" data-options="" data-labels="{}" data-groups="{}" data-checked="" hidden>
        <input type="hidden" id="hands-layer-value" defaultValue="" />
        <button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Add layer">Add layer</button>
      </div>
      <div id="hands-layers-empty" className="empty-note hands-layers-empty" hidden>No layers yet.</div>
      <div id="hands-correction-root" hidden />
      <div id="hands-constraints-root" hidden />
      <div id="hands-postprocessing-root" hidden />
    </>
  );
}

export const drawLayersFrame = (container: Element) => drawInto(container, <LayersFrame />);
