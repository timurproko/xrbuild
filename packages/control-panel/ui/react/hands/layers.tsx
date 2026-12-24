// The Layers tab's frame: the shared Add layer picker, the empty notes and the three sections' roots (Smoothing, Constraints, hand mesh),
// grouped under a heading for each layer type. The skeleton group lists its cards in run order, and hand meshes come after it because a
// mesh is fed the skeleton's final output. hands-layers.js mounts the sections into the roots; the Hands page and the Hands dialog on the
// Apps page both draw this.
import type { ReactNode } from 'react';
import { drawInto } from '../draw.tsx';
import { EmptyState } from '../composites/index.ts';

export function LayersFrame(): ReactNode {
  return (
    <>
      <EmptyState id="hands-post-empty">No plugins installed.</EmptyState>
      <div className="dropdown" id="hands-layer-picker" data-placeholder="Add layer" data-default="Add layer" data-options="" data-labels="{}" data-groups="{}" data-checked="" hidden>
        <input type="hidden" id="hands-layer-value" defaultValue="" />
        <button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Add layer">Add layer</button>
      </div>
      <EmptyState id="hands-layers-empty" className="hands-layers-empty" hidden>No layers yet.</EmptyState>
      <section className="xrb-stack hands-layer-group" data-layer-group="skeleton" aria-labelledby="hands-layer-group-skeleton">
        <h3 className="label hands-layer-group-title" id="hands-layer-group-skeleton">Skeleton</h3>
        <div id="hands-correction-root" hidden />
        <div id="hands-constraints-root" hidden />
      </section>
      <section className="xrb-stack hands-layer-group" data-layer-group="mesh" aria-labelledby="hands-layer-group-mesh">
        <h3 className="label hands-layer-group-title" id="hands-layer-group-mesh">Hand mesh</h3>
        <div id="hands-postprocessing-root" hidden />
      </section>
    </>
  );
}

export const drawLayersFrame = (container: Element) => drawInto(container, <LayersFrame />);
