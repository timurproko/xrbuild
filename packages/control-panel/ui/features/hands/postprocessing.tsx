// The markup of one post-processing layer section (the filter layer and the hand-mesh layer share it) and of the
// settings a plugin declares. The section's controller (hands-postprocessing.js) publishes what each control shows into
// its store (state/hands-layer-store.ts) and takes a person's edits back through the store's callbacks; the data
// attributes below are the markup tests and styles know the controls by: the mesh section's are `data-mesh-*`, the
// filter section's `data-correction-*`, so the two keep separate DOM identities. The declared settings are always
// `data-mesh-field` and `data-mesh-range`, in both sections. Every control is a design-system component.
import { useEffect, useMemo, useRef, type MouseEvent, type ReactNode, type RefObject } from 'react';
import { Badge, Button, Checkbox, CollapseButton, Field, Flex, Help, IconButton, NumberSlider, SelectField, Stack, Swatch, Switch } from '../../design-system/components/index.ts';
import { FormField, Recovery } from '../../design-system/composites/index.ts';
import { mountInto } from '../../shared/mount.tsx';
import { createLayerStore, type LayerCallbacks, type LayerModel, type LayerReading, type LayerSetting, type LayerStore } from '../../state/hands-layer-store.ts';
import { useStore } from '../../state/store.ts';

export type MeshSetting = LayerSetting;

const flag = (kind: string, name: string): Record<string, string> => ({ [`data-${kind}-${name}`]: '' });

const reading = (control: HTMLInputElement): LayerReading => ({ text: control.value, number: control.valueAsNumber, checked: control.checked, valid: control.validity.valid, message: control.validationMessage });

/**
 * Native `input` and `change` events, not React's `onChange`: a value set from outside and then announced (a test, a
 * paste) must reach the editor as a person's edit does, and React's change filter drops it. `read` says what the
 * control reports; a slider reports through the number it mirrors.
 */
function useControl(on: LayerCallbacks, key: string, read?: (control: HTMLInputElement) => LayerReading, enter = false): RefObject<HTMLInputElement | null> {
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = control.current;
    if (!element) return;
    const report = (control: HTMLInputElement) => (read ? read(control) : reading(control));
    const input = () => on.input(key, report(element)), change = () => on.change(key, report(element));
    const keydown = (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); on.enter(key, report(element)); } };
    element.addEventListener('input', input); element.addEventListener('change', change);
    if (enter) element.addEventListener('keydown', keydown);
    return () => { element.removeEventListener('input', input); element.removeEventListener('change', change); element.removeEventListener('keydown', keydown); };
  }, [on, key, read, enter]);
  return control;
}

function NumberSetting({ setting, model }: { setting: LayerSetting; model: LayerModel }) {
  const { key, label, hint, min, max, step } = setting, view = model.values[key]!;
  const number = useControl(model.on, key, undefined, true);
  // The slider mirrors the number: its move is the number's text, and the number's verdict decides whether it counts.
  const mirrored = useMemo(() => (control: HTMLInputElement) => { const n = number.current ?? control; n.value = control.value; return reading(n); }, [number]);
  const sliderControl = useControl(model.on, key, mirrored);
  return (
    <FormField label={label} hint={hint}>
      <NumberSlider className="hands-number-row" label={label} name={key} min={min} max={max} step={step ?? 'any'} text={view.text} value={view.slider} error={view.error || undefined} disabled={view.disabled} invalid={!!view.error} required
        numberProps={{ 'aria-label': label, 'data-mesh-field': key, ref: number }} sliderProps={{ 'aria-label': `${label} slider`, 'data-mesh-range': key, ref: sliderControl }} />
    </FormField>
  );
}

function BooleanSetting({ setting, model }: { setting: LayerSetting; model: LayerModel }) {
  const { key, label, hint } = setting, view = model.values[key]!, control = useControl(model.on, key);
  return (
    <FormField label={label} hint={hint}>
      <Switch name={key} aria-label={label} checked={view.checked} disabled={view.disabled} onChange={event => model.on.input(key, reading(event.currentTarget))} data-mesh-field={key} ref={control} />
    </FormField>
  );
}

function SelectSetting({ setting, model }: { setting: LayerSetting; model: LayerModel }) {
  const { key, label, hint, options = [] } = setting, view = model.values[key]!;
  return (
    <SelectField label={label} hint={hint} name={key} value={view.text} options={options.map(option => option.value)} labels={Object.fromEntries(options.map(option => [option.value, option.label]))} raw
      disabled={view.disabled} attributes={{ 'data-mesh-field': key, disabled: view.disabled }}
      onChange={text => model.on.change(key, { text, number: Number.NaN, checked: false, valid: true, message: '' })} />
  );
}

/**
 * Shared native stepUp/Down rejects step=any, so a number that declares none steps by a local bounded increment: a
 * hundredth of its range.
 */
function stepAny(event: MouseEvent<HTMLElement>) {
  const button = (event.target as HTMLElement).closest<HTMLElement>('[data-number-step]'), input = button?.closest('.xrb-number-control')?.querySelector('input');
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
        if (setting.type === 'boolean') return <BooleanSetting key={setting.key} setting={setting} model={model} />;
        if (setting.type === 'select') return <SelectSetting key={setting.key} setting={setting} model={model} />;
        return <NumberSetting key={setting.key} setting={setting} model={model} />;
      })}
    </Stack>
  );
}

function useBrightness(model: LayerModel) {
  const { host } = model, number = useRef<HTMLInputElement>(null), slider = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const controls = [number.current, slider.current].filter((control): control is HTMLInputElement => !!control), off = new AbortController();
    for (const control of controls) {
      control.addEventListener('input', () => host.brightness(control.value, false), { signal: off.signal });
      control.addEventListener('change', () => host.brightness(control.value, true), { signal: off.signal });
    }
    return () => off.abort();
  }, [host]);
  return { number, slider };
}

function Brightness({ model }: { model: LayerModel }) {
  const { number, slider } = useBrightness(model), { brightness, color } = model.appearance, locked = model.prerequisite;
  return (
    <Field as="div" label="Mesh color">
      <NumberSlider className="hands-number-row" label="Mesh brightness" min={0} max={2} step={0.01} text={brightness} value={Number.isFinite(Number(brightness)) && brightness !== '' ? Number(brightness) : ''} disabled={locked}
        numberProps={{ id: 'hands-mesh-brightness', 'aria-label': 'Mesh brightness', ref: number }} sliderProps={{ id: 'hands-mesh-brightness-range', 'aria-label': 'Mesh brightness slider', ref: slider }}
        after={<span className="xrb-inline-icons"><Swatch id="hands-mesh-color" label="Choose mesh color" color={color} disabled={locked} onClick={event => model.host.swatch(event.currentTarget)} /></span>} />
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
  const switchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = switchRef.current;
    if (!element) return;
    const change = () => on.toggle(element.checked);
    element.addEventListener('change', change);
    return () => element.removeEventListener('change', change);
  }, [on]);
  const cardRef = useRef<HTMLElement>(null);
  useEffect(() => { on.card(cardRef.current); return () => on.card(null); }, [on]);
  const axes = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = axes.current;
    if (!element) return;
    const change = () => model.host.axes(element.checked);
    element.addEventListener('change', change);
    return () => element.removeEventListener('change', change);
  }, [model.host]);
  const { badge, recovery } = model;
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
          <Button className="xrb-setup-install" {...a('install')} hidden={model.install.hidden} disabled={model.install.disabled} onClick={on.install}><span>Install</span></Button>
          <Button className="xrb-setup-install" {...a('delivery-retry')} hidden={model.deliveryRetry.hidden} disabled={model.deliveryRetry.disabled} onClick={on.deliveryRetry}><span>Retry</span></Button>
          {correction ? <Swatch id={swatchId} data-corrective-swatch="" label="Choose this layer's skeleton color" color={model.swatch.color} onClick={event => model.host.swatch(event.currentTarget)} /> : null}
          <Switch bare wrapperClassName={`hands-mesh-layer-switch${model.layerSwitch.pending ? ' is-pending' : ''}`} aria-label="Layer on" {...a('layer-enabled')} ref={switchRef} checked={model.layerSwitch.on}
            disabled={model.layerSwitch.disabled || model.layerSwitch.pending} aria-busy={model.layerSwitch.pending || undefined} onChange={event => on.toggle(event.currentTarget.checked)} />
          <IconButton icon="close" label="Remove layer" data-no-tooltip="" {...a('layer-remove')} onClick={on.remove} />
        </Flex>
        <Stack id={bodyId} data-layer-body="" hidden={model.collapsed}>
          <SettingFields model={model} kind={kind} />
          {model.jointAxes
            ? (
              <Field as="div" label="Show">
                <div className="hands-display-toggles" role="group" aria-label="Show">
                  <Checkbox label="Joint axes" data-joint-axes="" ref={axes} checked={model.axes.checked} disabled={model.axes.disabled} hint={model.axes.tooltip || undefined} onChange={event => model.host.axes(event.currentTarget.checked)} labelAttributes={{ 'data-joint-axes-choice': '' }} />
                </div>
              </Field>
            )
            : null}
          {correction ? null : <Brightness model={model} />}
          <Help as="p" {...a('readiness')} hidden={!model.readiness}>{model.readiness}</Help>
        </Stack>
      </Stack>
      <p {...a('runtime')} role="status" hidden>{model.runtime}</p>
      <Recovery hidden withMessage message={recovery.message} messageAttributes={a('message')} retryAttributes={a('retry')} discardAttributes={a('discard')} {...a('recovery')}
        discard={recovery.discard} busy={recovery.busy} onRetry={on.retry} onDiscard={on.discard} />
    </Stack>
  );
}

/** Draws the section's form into `root`; returns what takes it away. */
export const drawPostprocessingForm = (root: HTMLElement, correction: boolean, swatchId: string | undefined, jointAxes: boolean, store: LayerStore['store']) => mountInto(root, <PostprocessingForm correction={correction} swatchId={swatchId} jointAxes={jointAxes} store={store} />);
