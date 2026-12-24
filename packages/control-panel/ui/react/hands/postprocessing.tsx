// The markup of one post-processing layer section (the filter layer and the hand-mesh layer share it) and of the
// settings a plugin declares. hands-postprocessing.js reads and writes the controls by data attribute: the mesh section's
// attributes are `data-mesh-*`, the filter section's `data-correction-*`, so the two keep separate DOM identities. The
// declared settings are always `data-mesh-field` and `data-mesh-range`, in both sections.
import type { ReactNode } from 'react';
import { iconSvg } from '../../design-system.js';
import { Badge, Field } from '../design-system/index.ts';
import { PropertyField, type Property } from '../composites/index.ts';
import { drawInto } from '../draw.tsx';

export interface MeshSetting {
  key: string;
  label: string;
  type: 'boolean' | 'select' | 'number';
  hint?: string;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  step?: number;
}

const flag = (kind: string, name: string): Record<string, string> => ({ [`data-${kind}-${name}`]: '' });

/**
 * The section's form. `correction` draws the filter layer (a colour swatch) instead of the hand mesh (colour and brightness).
 * `jointAxes` adds a Show row with the Joint axes checkbox; only a page with a Hands preview asks for it, and the page runs it.
 */
export function PostprocessingForm({ correction, swatchId = 'hands-correction-color', jointAxes = false }: { correction: boolean; swatchId?: string; jointAxes?: boolean }): ReactNode {
  const kind = correction ? 'correction' : 'mesh';
  const a = (name: string) => flag(kind, name);
  const bodyId = correction ? `${swatchId}-layer-body` : 'hands-mesh-layer-body';
  return (
    <form className="xrb-stack hands-postprocessing" aria-label={correction ? 'Hand correction' : 'Hand post-processing'}>
      <select {...a('selector')} aria-label="Hand mesh" hidden />
      <div className="dropdown" {...a('layers')} data-default="Add layer" data-options="" data-labels="{}">
        <input type="hidden" {...a('layer-value')} defaultValue="" />
        <button type="button" className="dropdown-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="Add post-processing layer">Add layer</button>
      </div>
      <section className="hands-mesh-layer xrb-stack" {...a('layer')} hidden>
        {/* The grip and the chevron are run by hands-layers.js: the grip shows while two skeleton layers can swap places. */}
        <div className="row hands-mesh-layer-header">
          <button type="button" className="xrb-icon-button hands-layer-grip" data-layer-grip="" aria-label="Reorder layer" aria-keyshortcuts="ArrowUp ArrowDown" data-no-tooltip hidden dangerouslySetInnerHTML={{ __html: iconSvg('grip') }} />
          <button type="button" className="xrb-icon-button card-collapse hands-layer-collapse" data-layer-collapse="" aria-controls={bodyId} aria-expanded="true" aria-label="Collapse layer" data-tooltip="Collapse"><span className="card-chevron" aria-hidden="true" /></button>
          <strong {...a('layer-title')} /><span className="spacer" />
          <Badge tone="ok" {...a('ready')} hidden>Ready</Badge>
          <button type="button" className="xrb-setup-install" {...a('install')} hidden><span>Install</span></button>
          <button type="button" className="xrb-setup-install" {...a('delivery-retry')} hidden><span>Retry</span></button>
          {correction ? <button type="button" id={swatchId} data-corrective-swatch="" className="xrb-swatch" aria-label="Choose this layer's skeleton color" aria-haspopup="dialog" /> : null}
          <label className="xrb-switch hands-mesh-layer-switch"><input type="checkbox" {...a('layer-enabled')} aria-label="Layer on" /></label>
          <button type="button" className="xrb-icon-button" {...a('layer-remove')} aria-label="Remove layer" data-no-tooltip dangerouslySetInnerHTML={{ __html: iconSvg('close') }} />
        </div>
        <div className="xrb-stack" id={bodyId} data-layer-body="">
          <div className="xrb-stack" {...a('fields')} />
          {jointAxes
            ? (
              <Field as="div" label="Show">
                <div className="hands-display-toggles" role="group" aria-label="Show">
                  <label className="toggle" data-joint-axes-choice=""><input type="checkbox" data-joint-axes="" /> Joint axes</label>
                </div>
              </Field>
            )
            : null}
          {correction
            ? null
            : (
              <div className="xrb-field-label">Mesh color
                <span className="hands-number-row">
                  <input type="number" id="hands-mesh-brightness" aria-label="Mesh brightness" min={0} max={2} step={0.01} />
                  <input className="xrb-range" type="range" id="hands-mesh-brightness-range" aria-label="Mesh brightness slider" min={0} max={2} step={0.01} />
                  <span className="xrb-inline-icons"><button type="button" id="hands-mesh-color" className="xrb-swatch" aria-label="Choose mesh color" aria-haspopup="dialog" /></span>
                </span>
              </div>
            )}
          <p className="xrb-help" {...a('readiness')} hidden />
        </div>
      </section>
      <p {...a('runtime')} role="status" hidden />
      <div {...a('recovery')} hidden>
        <p className="field-error" {...a('message')} role="alert" />
        <div className="xrb-button-row"><button type="button" className="small" {...a('retry')}>Retry</button><button type="button" className="small" {...a('discard')} hidden>Use saved</button></div>
      </div>
    </form>
  );
}

/** A plugin's declared mesh setting as the shared property renderer draws it; hands-postprocessing.js finds each control by its data attributes. */
function meshProperty({ key, label, type, hint, options = [], min, max, step }: MeshSetting): Property {
  const attributes = { 'data-mesh-field': key };
  if (type === 'boolean') return { kind: 'boolean', label, name: key, hint, checked: false, attributes };
  if (type === 'select') return { kind: 'select', select: { label, hint, name: key, value: '', options: options.map(option => option.value), labels: Object.fromEntries(options.map(option => [option.value, option.label])), raw: true, attributes } };
  return { kind: 'number', label, name: key, hint, value: '', min, max, step, attributes, rangeAttributes: { 'data-mesh-range': key } };
}

/** The controls for the settings the selected plugin declares. */
export function SettingFields({ settings }: { settings: MeshSetting[] }): ReactNode {
  return settings.map(setting => <PropertyField key={setting.key} property={meshProperty(setting)} surface="drawn" />);
}

export const drawPostprocessingForm = (root: Element, correction: boolean, swatchId?: string, jointAxes = false) => drawInto(root, <PostprocessingForm correction={correction} swatchId={swatchId} jointAxes={jointAxes} />);
export const drawSettingFields = (fields: Element, settings: MeshSetting[]) => drawInto(fields, <SettingFields settings={settings} />);
