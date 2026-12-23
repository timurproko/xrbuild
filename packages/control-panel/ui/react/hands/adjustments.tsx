// The Hands adjustment editor's markup: the Transform and Display tabs' fields, the recovery block, the tab strip the
// Apps dialog needs when no page strip exists, and the colour context menu. The editor (hands-adjustments.js) reads and
// writes these controls by their data attributes, so each one carries the attribute it looks for.
import type { ReactNode } from 'react';
import { drawInto } from '../draw.tsx';
import { Field } from '../design-system/index.ts';

interface NumberSpec { key: string; label: string; min: number; max: number; step: number; swatch?: { key: string; label: string } }

const TRANSFORM: NumberSpec[] = [
  { key: 'offsetMm.x', label: 'X (mm)', min: -150, max: 150, step: 1 },
  { key: 'offsetMm.y', label: 'Y (mm)', min: -150, max: 150, step: 1 },
  { key: 'offsetMm.z', label: 'Z (mm)', min: -150, max: 150, step: 1 },
  { key: 'sizeFactor', label: 'Size', min: 0.5, max: 1.5, step: 0.01 },
];
const SKELETON: NumberSpec[] = [
  { key: 'appearance.jointDiameterMm', label: 'Joint diameter (mm)', min: 1, max: 40, step: 1, swatch: { key: 'jointColorLinear', label: 'Joint color' } },
  { key: 'appearance.boneDiameterMm', label: 'Bone diameter (mm)', min: 1, max: 30, step: 1, swatch: { key: 'boneColorLinear', label: 'Bone color' } },
  { key: 'appearance.opacity', label: 'Skeleton opacity', min: 0, max: 1, step: 0.001 },
  { key: 'appearance.shininess', label: 'Skeleton shininess', min: 0, max: 1, step: 0.01 },
  { key: 'appearance.indicatorDiameterMm', label: 'Indicator diameter (mm)', min: 1, max: 60, step: 1, swatch: { key: 'indicatorColorLinear', label: 'Indicator color' } },
  { key: 'appearance.indicatorOpacity', label: 'Indicator opacity', min: 0, max: 1, step: 0.01 },
];
const SHOW = [['showJoints', 'Joints'], ['showBones', 'Bones'], ['showPinchGrabIndicator', 'Pinch/grab']];

function Swatch({ field }: { field: { key: string; label: string } }) {
  const key = `appearance.${field.key}`;
  return (
    <span className="xrb-inline-icons">
      <input type="color" data-field={key} aria-label={field.label} hidden />
      <button type="button" className="xrb-swatch" data-color={key} aria-label={`Choose ${field.label.toLowerCase()}`} aria-haspopup="dialog" aria-pressed="true" />
    </span>
  );
}

/** A number with its slider (and swatch). The editor links the two by `data-field` and `data-range`. */
function NumberRow({ spec }: { spec: NumberSpec }) {
  const { key, label, min, max, step, swatch } = spec;
  return (
    <Field as="div" label={label}>
      <span className={`hands-number-row${swatch ? ' hands-number-row--color' : ''}`}>
        <input type="number" data-field={key} aria-label={label} min={min} max={max} step={step} required />
        <input className="xrb-range" type="range" data-range={key} aria-label={`${label} slider`} min={min} max={max} step={step} />
        {swatch ? <Swatch field={swatch} /> : null}
      </span>
    </Field>
  );
}

/** The editor's form. With a page `setup` panel Transform is a tab beside it and starts hidden. */
export function AdjustmentsForm({ prefix, setup }: { prefix: string; setup: boolean }): ReactNode {
  return (
    <form className="xrb-stack hands-adjustment-sections" aria-label="Hand adjustments">
      <section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-geometry`} aria-labelledby={`${prefix}-tab-geometry`} hidden={setup}>
        {TRANSFORM.map(spec => <NumberRow key={spec.key} spec={spec} />)}
      </section>
      <section className="xrb-sidebar-section" role="tabpanel" id={`${prefix}-panel-appearance`} aria-labelledby={`${prefix}-tab-appearance`} hidden>
        {/* The skeleton's own options; dimmed and inert while the skeleton is not displayed. */}
        <div className="hands-skeleton-group" data-skeleton-group>
          <h2 className="hands-skeleton-heading">Skeleton</h2>
          <Field label="Show">
            <div className="hands-display-toggles" data-display-toggles role="group" aria-label="Show">
              {SHOW.map(([key, label]) => <label key={key} className="toggle"><input type="checkbox" data-field={`appearance.${key}`} /> {label}</label>)}
            </div>
          </Field>
          {SKELETON.map(spec => <NumberRow key={spec.key} spec={spec} />)}
        </div>
        {/* The preset's mesh colour and brightness: edited from the Mesh tab's layer card, saved and delivered like the rest. */}
        <span className="hands-mesh-appearance" hidden>
          <input type="color" data-field="appearance.meshColorLinear" aria-label="Mesh color" hidden /><span data-color="appearance.meshColorLinear" />
          <input type="number" data-field="appearance.meshBrightness" aria-label="Mesh brightness" min={0} max={2} step="any" required hidden />
        </span>
      </section>
      <div className="xrb-stack hands-adjustments-recovery" data-recovery hidden>
        <p className="field-error" data-status role="alert" />
        <div className="xrb-button-row"><button type="button" className="small" data-action="retry">Retry</button><button type="button" className="small" data-action="discard" hidden>Use saved</button></div>
      </div>
    </form>
  );
}

/** The tab strip of an editor that has no page strip to adopt (the Apps dialog); the first tab is Setup only beside a setup panel. */
export function AdjustmentTabs({ prefix, setup }: { prefix: string; setup: boolean }): ReactNode {
  const tabs = [...(setup ? [['setup', 'Setup']] : []), ['geometry', 'Transform'], ['appearance', 'Display']];
  return tabs.map(([section, label], index) => {
    const selected = index === 0;
    return <button key={section} type="button" className="xrb-tab" role="tab" id={`${prefix}-tab-${section}`} data-tab={section} aria-controls={`${prefix}-panel-${section}`} aria-selected={selected} tabIndex={selected ? 0 : -1}>{label}</button>;
  });
}

/** The menu a right-click on a colour swatch opens. */
export function ColorMenuItems(): ReactNode {
  return (
    <>
      <button type="button" role="menuitem" data-color-action="copy">Copy color</button>
      <button type="button" role="menuitem" data-color-action="paste">Paste color</button>
    </>
  );
}

/** Draws the editor's form into `root`; returns what takes it away. */
export const drawAdjustmentsForm = (root: Element, prefix: string, setup: boolean) => drawInto(root, <AdjustmentsForm prefix={prefix} setup={setup} />);
/** Draws the tabs of an editor with no page strip into `strip`. */
export const drawAdjustmentTabs = (strip: Element, prefix: string, setup: boolean) => drawInto(strip, <AdjustmentTabs prefix={prefix} setup={setup} />);
/** Fills the colour menu's element. */
export const drawColorMenu = (menu: Element) => drawInto(menu, <ColorMenuItems />);
