// The markup of one post-processing layer section (the filter layer and the hand-mesh layer share it) and of the
// settings a plugin declares. hands-postprocessing.js reads and writes the controls by data attribute: the mesh section's
// attributes are `data-mesh-*`, the filter section's `data-correction-*`, so the two keep separate DOM identities. The
// declared settings are always `data-mesh-field` and `data-mesh-range`, in both sections. Every control is a design-system
// component; the section's editor still owns the values and states of the controls inside it.
import type { ReactNode } from 'react';
import { Badge, Button, Checkbox, CollapseButton, Field, Flex, Help, IconButton, NumberSlider, Select, Stack, Swatch, Switch } from '../../design-system/components/index.ts';
import { PropertyField, Recovery, type Property } from '../../design-system/composites/index.ts';
import { mountInto } from '../../shared/mount.tsx';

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
    <Stack as="form" className="hands-postprocessing" aria-label={correction ? 'Hand correction' : 'Hand post-processing'}>
      <select {...a('selector')} aria-label="Hand mesh" hidden />
      {/* The section's own picker: the editor lists its layers here and the page's Add layer picker forwards a choice to it. */}
      <Select name="layer" value="" options={[]} defaultLabel="Add layer" attributes={a('layer-value')} buttonAttributes={{ 'aria-label': 'Add post-processing layer' }} owner={a('layers')} />
      <Stack as="section" className="hands-mesh-layer" {...a('layer')} hidden>
        {/* The grip and the chevron are run by hands-layers.js: the grip shows while two skeleton layers can swap places. */}
        <Flex className="hands-mesh-layer-header">
          <IconButton icon="grip" label="Reorder layer" className="hands-layer-grip" data-layer-grip="" aria-keyshortcuts="ArrowUp ArrowDown" data-no-tooltip="" hidden />
          <CollapseButton name="layer" className="hands-layer-collapse" controls={bodyId} collapsed={false} label="layer" attributes={{ 'data-layer-collapse': '' }} />
          <strong {...a('layer-title')} /><span className="spacer" />
          <Badge tone="ok" {...a('ready')} hidden>Ready</Badge>
          <Button className="xrb-setup-install" {...a('install')} hidden><span>Install</span></Button>
          <Button className="xrb-setup-install" {...a('delivery-retry')} hidden><span>Retry</span></Button>
          {correction ? <Swatch id={swatchId} data-corrective-swatch="" label="Choose this layer's skeleton color" /> : null}
          <Switch bare wrapperClassName="hands-mesh-layer-switch" aria-label="Layer on" {...a('layer-enabled')} />
          <IconButton icon="close" label="Remove layer" data-no-tooltip="" {...a('layer-remove')} />
        </Flex>
        <Stack id={bodyId} data-layer-body="">
          <Stack {...a('fields')} />
          {jointAxes
            ? (
              <Field as="div" label="Show">
                <div className="hands-display-toggles" role="group" aria-label="Show">
                  <Checkbox label="Joint axes" data-joint-axes="" labelAttributes={{ 'data-joint-axes-choice': '' }} />
                </div>
              </Field>
            )
            : null}
          {correction
            ? null
            : (
              <Field as="div" label="Mesh color">
                <NumberSlider className="hands-number-row" label="Mesh brightness" min={0} max={2} step={0.01}
                  numberProps={{ id: 'hands-mesh-brightness', 'aria-label': 'Mesh brightness' }} sliderProps={{ id: 'hands-mesh-brightness-range', 'aria-label': 'Mesh brightness slider' }}
                  after={<span className="xrb-inline-icons"><Swatch id="hands-mesh-color" label="Choose mesh color" /></span>} />
              </Field>
            )}
          <Help as="p" {...a('readiness')} hidden />
        </Stack>
      </Stack>
      <p {...a('runtime')} role="status" hidden />
      <Recovery hidden withMessage messageAttributes={a('message')} retryAttributes={a('retry')} discardAttributes={a('discard')} {...a('recovery')} />
    </Stack>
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
  return settings.map(setting => <PropertyField key={setting.key} property={meshProperty(setting)} />);
}

export const drawPostprocessingForm = (root: HTMLElement, correction: boolean, swatchId?: string, jointAxes = false) => mountInto(root, <PostprocessingForm correction={correction} swatchId={swatchId} jointAxes={jointAxes} />);
export const drawSettingFields = (fields: HTMLElement, settings: MeshSetting[]) => mountInto(fields, <SettingFields settings={settings} />);
