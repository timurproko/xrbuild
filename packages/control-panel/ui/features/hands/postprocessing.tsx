// The markup of one post-processing layer section (the filter layer and the hand-mesh layer share it) and of the
// settings a plugin declares. The section's controller (hands-postprocessing.js) publishes what each control shows into
// its store (state/hands-layer-store.ts) and takes a person's edits back through the store's callbacks; the data
// attributes below are the markup tests and styles know the controls by: the mesh section's are `data-mesh-*`, the
// filter section's `data-correction-*`, so the two keep separate DOM identities. The declared settings are always
// `data-mesh-field` and `data-mesh-range`, in both sections. Every control is a design-system component.
import { useEffect, useMemo, useRef, type MouseEvent, type ReactNode } from 'react';
import { Badge, Button, Checkbox, CollapseButton, Field, Flex, Help, IconButton, NumberSlider, Stack, Swatch, Switch } from '../../design-system/components/index.ts';
import { PropertyField, Recovery } from '../../design-system/composites/index.ts';
import { mountInto } from '../../shared/mount.tsx';
import { readControl, useNativeControl, type ControlReading } from '../../shared/native-control.ts';
import { createLayerStore, type LayerModel, type LayerSetting, type LayerStore } from '../../state/hands-layer-store.ts';
import { useStore } from '../../state/store.ts';

export type MeshSetting = LayerSetting;

const flag = (kind: string, name: string): Record<string, string> => ({ [`data-${kind}-${name}`]: '' });

/** One declared setting, drawn by the shared PropertyField with the layer's view and the native listeners the editor reads edits through. */
function Setting({ setting, model }: { setting: LayerSetting; model: LayerModel }) {
  const { key, label, hint, min, max, step, options = [], type } = setting, view = model.values[key]!, { on } = model;
  const handlers = useMemo(() => ({
    input: (reading: ControlReading) => on.input(key, reading), change: (reading: ControlReading) => on.change(key, reading),
    enter: type === 'number' ? (reading: ControlReading) => on.enter(key, reading) : undefined,
  }), [on, key, type]);
  const number = useNativeControl(handlers);
  // The slider mirrors the number: its move is the number's text, and the number's verdict decides whether it counts.
  const mirrored = useMemo(() => (control: HTMLInputElement) => { const n = number.current ?? control; n.value = control.value; return readControl(n); }, [number]);
  const slider = useNativeControl({ input: handlers.input, change: handlers.change }, mirrored);
  const common = { label, name: key, hint, disabled: view.disabled, attributes: { 'data-mesh-field': key } };
  if (type === 'boolean') return <PropertyField property={{ kind: 'boolean', ...common, checked: view.checked, controlled: { onChange: event => on.input(key, readControl(event.currentTarget)), ref: number } }} />;
  if (type === 'select') {
    return <PropertyField property={{ kind: 'select', select: { label, hint, name: key, value: view.text, options: options.map(option => option.value), labels: Object.fromEntries(options.map(option => [option.value, option.label])), raw: true,
      disabled: view.disabled, attributes: { 'data-mesh-field': key, disabled: view.disabled }, onChange: text => on.change(key, { text, number: Number.NaN, checked: false, valid: true, message: '' }) } }} />;
  }
  return <PropertyField property={{ kind: 'number', ...common, value: view.text, min, max, step: step ?? 'any', error: view.error || undefined, rangeAttributes: { 'data-mesh-range': key }, controlled: { text: view.text, slider: view.slider, numberRef: number, sliderRef: slider } }} />;
}

/**
 * Shared native stepUp/Down rejects step=any, so a number that declares none steps by a local bounded increment: a
 * hundredth of its range.
 */
function stepAny(event: MouseEvent<HTMLElement>) {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-number-step]'), input = button?.closest('.ds-number-control')?.querySelector('input');
  if (!button || !input || input.disabled || input.step !== 'any') return;
  event.preventDefault(); event.nativeEvent.stopImmediatePropagation();
  const min = Number(input.min), max = Number(input.max), delta = (max - min) / 100 || 1;
  input.value = String(Math.min(max, Math.max(min, (Number.isFinite(input.valueAsNumber) ? input.valueAsNumber : min) + (button.dataset.numberStep === 'up' ? delta : -delta))));
  input.dispatchEvent(new Event('change', { bubbles: true }));
}

/** The controls for the settings the selected plugin declares; the list is keyed by the plugin's declaration, so a new schema draws them anew. */
function SettingFields({ model, kind }: { model: LayerModel; kind: string }) {
  return (
    <Stack key={model.settingsKey} onClickCapture={stepAny} {...flag(kind, 'fields')}>
      {model.settings.map(setting => {
        if (!model.values[setting.key]) return null;
        return <Setting key={setting.key} setting={setting} model={model} />;
      })}
    </Stack>
  );
}

function useBrightness({ host }: LayerModel) {
  const handlers = useMemo(() => ({ input: (reading: ControlReading) => host.brightness(reading.text, false), change: (reading: ControlReading) => host.brightness(reading.text, true) }), [host]);
  return { number: useNativeControl(handlers), slider: useNativeControl(handlers) };
}

function Brightness({ model }: { model: LayerModel }) {
  const { number, slider } = useBrightness(model), { brightness, color } = model.appearance, locked = model.prerequisite;
  return (
    <Field as="div" label="Mesh color">
      <NumberSlider className="hands-number-row" label="Mesh brightness" min={0} max={2} step={0.01} text={brightness} value={Number.isFinite(Number(brightness)) && brightness !== '' ? Number(brightness) : ''} disabled={locked}
        numberProps={{ id: 'hands-mesh-brightness', 'aria-label': 'Mesh brightness', ref: number }} sliderProps={{ id: 'hands-mesh-brightness-range', 'aria-label': 'Mesh brightness slider', ref: slider }}
        after={<span className="ds-inline-icons"><Swatch id="hands-mesh-color" label="Choose mesh color" color={color} disabled={locked} onClick={event => model.host.swatch(event.currentTarget)} /></span>} />
    </Field>
  );
}

function useSection(store: LayerStore['store'] | undefined, correction: boolean, swatchId: string | undefined, jointAxes: boolean): LayerModel {
  const fallback = useMemo(() => createLayerStore(correction ? 'correction' : 'mesh', swatchId, jointAxes).store, [correction, swatchId, jointAxes]);
  return useStore(store ?? fallback).model!;
}

/**
 * The section's form. `correction` draws the filter layer (a colour swatch) instead of the hand mesh (colour and brightness).
 * `jointAxes` adds a Show row with the Joint axes checkbox; only a page with a Hands preview asks for it, and the page runs it.
 */
export function PostprocessingForm({ correction, swatchId = 'hands-correction-color', jointAxes = false, store }: { correction: boolean; swatchId?: string; jointAxes?: boolean; store?: LayerStore['store'] }): ReactNode {
  const model = useSection(store, correction, swatchId, jointAxes), { on } = model, kind = correction ? 'correction' : 'mesh';
  const a = (name: string) => flag(kind, name);
  const bodyId = correction ? `${swatchId}-layer-body` : 'hands-mesh-layer-body';
  const switchRef = useNativeControl(useMemo(() => ({ change: (reading: ControlReading) => on.toggle(reading.checked) }), [on]));
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => { on.card(cardRef.current); return () => on.card(null); }, [on]);
  const axes = useNativeControl(useMemo(() => ({ change: (reading: ControlReading) => model.host.axes(reading.checked) }), [model.host]));
  const { badge, recovery } = model;
  // What the layer receives, drawn in the Hands preview only (saved with the Display choices, never in a preset).
  const input = model.input.shown ? model.input : null;
  return (
    <Stack as="form" className="hands-postprocessing" aria-label={correction ? 'Hand correction' : 'Hand post-processing'} onSubmit={event => event.preventDefault()}>
      <Stack as="section" ref={cardRef} className={`hands-mesh-layer${model.prerequisite ? ' is-prerequisite' : ''}${model.off ? ' is-off' : ''}`} {...a('layer')} hidden={!model.shown}
        data-collapsed={model.collapsed ? '' : undefined} data-dragging={model.dragging ? '' : undefined} data-drop={model.drop || undefined}>
        {/* The grip and the chevron are run by hands-layers.js: the grip shows while two skeleton layers can swap places. */}
        <Flex className="hands-mesh-layer-header">
          <IconButton icon="grip" label={`Reorder ${model.title || 'layer'}`} className="hands-layer-grip" data-layer-grip="" aria-keyshortcuts="ArrowUp ArrowDown" data-no-tooltip="" hidden={model.gripHidden} />
          <CollapseButton name="layer" className="hands-layer-collapse" controls={bodyId} collapsed={model.collapsed} onToggle={on.collapse} label={model.title || 'layer'} attributes={{ 'data-layer-collapse': '' }} />
          <strong {...a('layer-title')}>{model.title}</strong><span className="spacer" />
          <Badge tone={badge.tone as 'ok'} {...a('ready')} data-prerequisite={String(badge.prerequisite)} hidden={badge.hidden}>{badge.label}</Badge>
          <Button className="ds-setup-install" {...a('install')} hidden={model.install.hidden} disabled={model.install.disabled} onClick={on.install}><span>Install</span></Button>
          <Button className="ds-setup-install" {...a('delivery-retry')} hidden={model.deliveryRetry.hidden} disabled={model.deliveryRetry.disabled} onClick={on.deliveryRetry}><span>Retry</span></Button>
          {correction ? <Swatch id={swatchId} data-corrective-swatch="" label="Choose this layer's skeleton color" color={model.swatch.color} onClick={event => model.host.swatch(event.currentTarget)} /> : null}
          <Switch wrapperClassName={`hands-mesh-layer-switch${model.layerSwitch.pending ? ' is-pending' : ''}`} aria-label="Layer on" {...a('layer-enabled')} ref={switchRef} checked={model.layerSwitch.on}
            disabled={model.layerSwitch.disabled || model.layerSwitch.pending} aria-busy={model.layerSwitch.pending || undefined} onChange={event => on.toggle(event.currentTarget.checked)} />
          <IconButton icon="trash" tone="danger" label="Remove layer" data-no-tooltip="" {...a('layer-remove')} onClick={on.remove} />
        </Flex>
        <Stack id={bodyId} data-layer-body="" hidden={model.collapsed}>
          <SettingFields model={model} kind={kind} />
          {model.jointAxes || input
            ? (
              <Field as="div" label="Show">
                <div className="hands-display-toggles" role="group" aria-label="Show">
                  {input ? <Checkbox label="Input skeleton" data-layer-input="" checked={input.checked} disabled={input.disabled} hint={input.tooltip || undefined} onChange={event => model.host.input(event.currentTarget.checked)} /> : null}
                  {model.jointAxes ? <Checkbox label="Joint axes" data-joint-axes="" ref={axes} checked={model.axes.checked} disabled={model.axes.disabled} hint={model.axes.tooltip || undefined} onChange={event => model.host.axes(event.currentTarget.checked)} labelAttributes={{ 'data-joint-axes-choice': '' }} /> : null}
                </div>
              </Field>
            )
            : null}
          {correction ? null : <Brightness model={model} />}
          <dl className="hands-layer-readouts" {...a('readouts')} hidden={!model.readouts.length} aria-label="Live readouts">
            {model.readouts.map(row => <div key={row.id}><dt>{row.label}</dt><dd {...a(`readout-${row.id}`)}>{row.value}</dd></div>)}
          </dl>
          <Help as="p" {...a('readiness')} hidden={!model.readiness}>{model.readiness}</Help>
        </Stack>
      </Stack>
      <p {...a('runtime')} role="status" hidden>{model.runtime}</p>
      <Recovery discardOnly hidden={!recovery.discard} withMessage message={recovery.message} messageAttributes={a('message')} retryAttributes={a('retry')} discardAttributes={a('discard')} {...a('recovery')}
        discard={recovery.discard} busy={recovery.busy} onRetry={on.retry} onDiscard={on.discard} />
    </Stack>
  );
}

/** Draws the section's form into `root`; returns what takes it away. */
export const drawPostprocessingForm = (root: HTMLElement, correction: boolean, swatchId: string | undefined, jointAxes: boolean, store: LayerStore['store']) => mountInto(root, <PostprocessingForm correction={correction} swatchId={swatchId} jointAxes={jointAxes} store={store} />);
