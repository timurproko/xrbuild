import { useRef, type Ref } from 'react';
import { Button, Dial, Dialog, GlassCard, OptionTiles, Segmented, Slider, StepBar, Stepper, Swatches, Switch, TextField, Trackball,
  type ButtonProps, type DialProps, type DialogProps, type GlassCardProps, type OptionTilesProps, type SegmentedProps, type SliderProps, type StepBarProps, type StepperProps, type SwatchesProps, type SwitchProps, type TextFieldProps, type TrackballProps } from '@app/ui-components';
import type * as Kit from '@app/runtime/ui';
import { useVoiceAssistant, useVoiceControl } from '../react.tsx';
import type { ControlAction, ControlOption, ControlRange, ControlState } from '../types.ts';

/**
 * Adapters that declare UI Kit's controls to Voice Assistant. Each renders the kit control with the props it was given and
 * adds the declaration; performing an action raises the same event a click, a drag or a poke raises, so the app's own
 * `onClick`, `onChange`, `onOpen` and `onClose` handlers run exactly as they do for a hand or a mouse.
 */
export interface VoiceProps { voiceId: string; voiceLabel?: string; voiceAliases?: readonly string[] }

type Emitter = { emit(type: string, detail: Record<string, unknown>): void };
/** Control.emit is the kit's own event path: the listeners the React adapter wired to `onClick` and friends. */
const raise = (control: unknown, type: string, detail: Record<string, unknown>) => (control as Emitter).emit(type, { source: 'voice', ...detail });

function mergeRefs<T>(...refs: Array<Ref<T> | undefined>) {
  return (value: T | null) => { for (const ref of refs) { if (typeof ref === 'function') ref(value); else if (ref) (ref as { current: T | null }).current = value; } };
}

/** Shows that voice just changed a control: the kit draws a ring around its body (Control.setHighlighted) until it is turned off. */
const markedByVoice = (ref: { current: Kit.Control | null }) => (on: boolean) => { ref.current?.setHighlighted(on); };

const stateOf = (control: Kit.Control | null, props: { enabled?: boolean; visible?: boolean }, value?: ControlState['value']): ControlState =>
  ({ value, enabled: props.enabled ?? true, visible: props.visible !== false, hover: control?.pointedAt ?? false });

/** Units a person says for a 0 to 1 control: 70 percent is 0.7 of a 0 to 100 % range. */
const toUnits = (norm: number, range: ControlRange) => range.min + norm * (range.max - range.min);
const toNorm = (value: number, range: ControlRange) => (value - range.min) / (range.max - range.min);

/** `submit`: the button that moves the app on; voice refuses it, and names what is missing, while a required text field is empty. */
export function VoiceButton({ voiceId, voiceLabel, voiceAliases, submit, ...props }: ButtonProps & VoiceProps & { submit?: boolean }) {
  const ref = useRef<Kit.Button>(null);
  useVoiceControl({ id: voiceId, kind: 'button', label: voiceLabel ?? props.text ?? props.title, aliases: voiceAliases, submit,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props),
    perform: action => { if (action.type === 'activate') raise(ref.current, 'click', {}); } });
  return <Button {...props} ref={mergeRefs(ref, props.ref)} />;
}

/**
 * A text field declared to Voice Assistant. Voice can open it (focus), fill it, clear it and leave it (close); while it has
 * focus each spoken sentence is added to it. It is controlled like the kit's TextField: `value` is the app's text and
 * `onChange` hears typing and speech alike, with `source` `voice` for speech.
 */
export function VoiceTextField({ voiceId, voiceLabel, voiceAliases, ...props }: TextFieldProps & VoiceProps) {
  const ref = useRef<Kit.TextField>(null);
  const assistant = useVoiceAssistant();
  const { onOpen, onClose } = props;
  useVoiceControl({ id: voiceId, kind: 'text', label: voiceLabel ?? props.title, aliases: voiceAliases, required: props.required,
    highlight: markedByVoice(ref),
    invalid: message => ref.current?.setError(message ?? ''),
    read: () => ({ ...stateOf(ref.current, props, ref.current?.value ?? props.value ?? ''), focus: ref.current?.focused ?? false }),
    perform: action => {
      const field = ref.current;
      if (!field) return;
      if (action.type === 'open') field.focus('voice');
      else if (action.type === 'close') field.blur('voice');
      else if (action.type === 'fill') { field.setValue(action.text); raise(field, 'change', { value: action.text }); }
    } });
  return <TextField {...props} ref={mergeRefs(ref, props.ref)}
    onOpen={detail => { assistant?.registry.setFocus(voiceId); onOpen?.(detail); }}
    onClose={detail => { if (assistant?.registry.focus === voiceId) assistant.registry.setFocus(undefined); onClose?.(detail); }} />;
}

export function VoiceSwitch({ voiceId, voiceLabel, voiceAliases, ...props }: SwitchProps & VoiceProps) {
  const ref = useRef<Kit.Switch>(null);
  useVoiceControl({ id: voiceId, kind: 'toggle', label: voiceLabel ?? props.title, aliases: voiceAliases,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, ref.current?.isOn ?? props.initialOn ?? false),
    perform: action => { if (action.type === 'toggle') ref.current?.set(action.on, 'code'); } });
  return <Switch {...props} ref={mergeRefs(ref, props.ref)} />;
}

/** `values` are the stable option values the model says; without them each option is its own text. */
export function VoiceSegmented({ voiceId, voiceLabel, voiceAliases, values, optionAliases, ...props }: SegmentedProps & VoiceProps & { values?: readonly string[]; optionAliases?: readonly (readonly string[])[] }) {
  const ref = useRef<Kit.Segmented>(null);
  const options: ControlOption[] = props.options.map((label, i) => ({ value: values?.[i] ?? label, label, aliases: optionAliases?.[i] }));
  useVoiceControl({ id: voiceId, kind: 'choice', label: voiceLabel ?? props.title, aliases: voiceAliases, options,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, options[ref.current?.index ?? props.initialIndex ?? 0]?.value),
    perform: action => { if (action.type === 'choose') ref.current?.select(options.findIndex(option => option.value === action.option), 'code'); } });
  return <Segmented {...props} ref={mergeRefs(ref, props.ref)} />;
}

/**
 * A continuous slider speaks in `range` units. A stepped slider with names is a choice among them, with `values` as the stable
 * option values; a stepped one without names is a number over `range`.
 */
export function VoiceSlider({ voiceId, voiceLabel, voiceAliases, range, values, optionAliases, ...props }: SliderProps & VoiceProps & { range?: ControlRange; values?: readonly string[]; optionAliases?: readonly (readonly string[])[] }) {
  const ref = useRef<Kit.Slider>(null);
  const names = props.labels ?? null;
  const options: ControlOption[] | undefined = names?.map((label, i) => ({ value: values?.[i] ?? label, label, aliases: optionAliases?.[i] }));
  const span: ControlRange = range ?? { min: 0, max: 1 };
  // The kit sets a slider's thumb and raises `change` only from input, so the adapter does both, as the input path does.
  const move = (norm: number) => {
    const slider = ref.current;
    if (!slider) return;
    const steps = slider.steps;
    const value = steps ? Math.round(norm * (steps - 1)) / (steps - 1) : Math.min(1, Math.max(0, norm));
    if (value === slider.value) return;
    slider.value = value;
    slider.showStatus();
    raise(slider, 'change', { value, step: slider.step });
  };
  useVoiceControl({ id: voiceId, kind: options ? 'choice' : 'slider', label: voiceLabel ?? props.title, aliases: voiceAliases, options, range: options ? undefined : span,
    highlight: markedByVoice(ref),
    read: () => {
      const slider = ref.current;
      const norm = slider?.value ?? props.value ?? 0;
      return stateOf(slider, props, options ? options[slider?.step ?? 0]?.value : toUnits(norm, span));
    },
    perform: (action: ControlAction) => {
      if (action.type === 'set') move(toNorm(action.value, span));
      else if (action.type === 'choose' && options) move(options.findIndex(option => option.value === action.option) / (options.length - 1));
    } });
  return <Slider {...props} ref={mergeRefs(ref, props.ref)} />;
}

export function VoiceDial({ voiceId, voiceLabel, voiceAliases, range, ...props }: DialProps & VoiceProps & { range?: ControlRange }) {
  const ref = useRef<Kit.Dial>(null);
  const span: ControlRange = range ?? { min: 0, max: 1 };
  useVoiceControl({ id: voiceId, kind: 'slider', label: voiceLabel ?? props.title, aliases: voiceAliases, range: span,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, toUnits(ref.current?.value ?? 0, span)),
    perform: action => {
      const dial = ref.current;
      if (action.type !== 'set' || !dial) return;
      const value = Math.min(1, Math.max(0, toNorm(action.value, span)));
      if (value === dial.value) return;
      dial.value = value;
      dial.status.set(`Value: ${value.toFixed(2)}`);
      raise(dial, 'change', { value });
    } });
  return <Dial {...props} ref={mergeRefs(ref, props.ref)} />;
}

const AXES: ControlOption[] = [{ value: 'free', label: 'Full' }, { value: 'x', label: 'X' }, { value: 'y', label: 'Y' }, { value: 'z', label: 'Z' }];

/** The trackball's locked axis as a choice. The kit has no event for it, so the app learns of the change through `onAxis`. */
export function VoiceTrackball({ voiceId, voiceLabel, voiceAliases, onAxis, ...props }: TrackballProps & VoiceProps & { onAxis?(axis: string): void }) {
  const ref = useRef<Kit.Trackball>(null);
  useVoiceControl({ id: voiceId, kind: 'choice', label: voiceLabel ?? props.title, aliases: voiceAliases, options: AXES,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, ref.current?.axis ?? props.axis ?? 'free'),
    perform: action => {
      if (action.type !== 'choose' || !ref.current) return;
      ref.current.axis = action.option as Kit.Trackball['axis'];
      onAxis?.(action.option);
    } });
  return <Trackball {...props} ref={mergeRefs(ref, props.ref)} />;
}

/** A dialog is a window while it is open: only it takes voice, and cancel, close or no close it. */
export function VoiceDialog({ voiceId, voiceLabel, voiceAliases, ...props }: DialogProps & VoiceProps) {
  const ref = useRef<Kit.Dialog>(null);
  useVoiceControl({ id: voiceId, kind: 'dialog', label: voiceLabel ?? props.title ?? voiceId, aliases: voiceAliases, window: voiceId,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, ref.current?.isOpen ?? false),
    perform: action => { if (action.type === 'open') ref.current?.open('code'); else if (action.type === 'close') ref.current?.close('code'); } });
  return <Dialog {...props} ref={mergeRefs(ref, props.ref)} />;
}

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'action';

/**
 * How a card shown over the scene as a window is heard: while it shows, only its actions take voice. `dismiss` is the action that
 * closes it without doing anything (cancel, close and no press it); `guarded` are the actions that cannot be taken back, which
 * voice presses only on their own names.
 */
export interface VoiceWindow { dismiss?: string; guarded?: readonly string[] }

/** A card's action buttons are buttons of their own: `voiceId-<action text>` for each. */
export function VoiceGlassCard({ voiceId, voiceAliases, voiceWindow, ...props }: GlassCardProps & { voiceId: string; voiceAliases?: Record<string, readonly string[]>; voiceWindow?: VoiceWindow }) {
  const ref = useRef<Kit.GlassCard>(null);
  return <>
    {(props.actions ?? []).map((text, index) => <CardAction key={text} id={`${voiceId}-${slug(text)}`} label={text} aliases={voiceAliases?.[text]} card={ref} index={index} enabled={props.enabled} visible={props.visible}
      window={voiceWindow ? voiceId : undefined} dismiss={voiceWindow?.dismiss === text} guarded={voiceWindow?.guarded?.includes(text) ?? false} />)}
    <GlassCard {...props} ref={mergeRefs(ref, props.ref)} />
  </>;
}

function CardAction({ id, label, aliases, card, index, enabled, visible, window, dismiss, guarded }: { id: string; label: string; aliases?: readonly string[]; card: { current: Kit.GlassCard | null }; index: number; enabled?: boolean; visible?: boolean; window?: string; dismiss: boolean; guarded: boolean }) {
  useVoiceControl({ id, kind: 'button', label, aliases, window, dismiss, guarded,
    highlight: markedByVoice({ get current() { return card.current?.actions[index] ?? null; } }),
    read: () => stateOf(card.current?.actions[index] ?? null, { enabled, visible }),
    perform: action => { if (action.type === 'activate') raise(card.current?.actions[index], 'click', {}); } });
  return null;
}

/** What a person says for each option besides its label: `optionAliases[i]` for item i, in any language. */
interface OptionNames { optionAliases?: readonly (readonly string[])[] }

/**
 * Swatches as a choice: each chip is an option whose value is the item's `value` and whose spoken name is its label, with
 * `optionAliases` for other names ("red", "красный", "czerwony", "rot").
 */
export function VoiceSwatches({ voiceId, voiceLabel, voiceAliases, optionAliases, ...props }: SwatchesProps & VoiceProps & OptionNames) {
  const ref = useRef<Kit.Swatches>(null);
  const options: ControlOption[] = props.items.map((item, i) => ({ value: item.value, label: item.label, aliases: optionAliases?.[i] }));
  useVoiceControl({ id: voiceId, kind: 'choice', label: voiceLabel ?? props.title, aliases: voiceAliases, options,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, options[ref.current?.index ?? props.initialIndex ?? 0]?.value),
    perform: action => { if (action.type === 'choose') ref.current?.select(options.findIndex(option => option.value === action.option), 'voice'); } });
  return <Swatches {...props} ref={mergeRefs(ref, props.ref)} />;
}

/** Option tiles as a choice, the same way: the tile's `value`, its name as the label, `optionAliases` for other names. With no tile picked the value is empty. */
export function VoiceOptionTiles({ voiceId, voiceLabel, voiceAliases, optionAliases, ...props }: OptionTilesProps & VoiceProps & OptionNames) {
  const ref = useRef<Kit.OptionTiles>(null);
  const options: ControlOption[] = props.items.map((item, i) => ({ value: item.value, label: item.label, aliases: optionAliases?.[i] }));
  useVoiceControl({ id: voiceId, kind: 'choice', label: voiceLabel ?? props.title, aliases: voiceAliases, options,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, options[ref.current?.index ?? props.initialIndex ?? -1]?.value ?? ''),
    perform: action => { if (action.type === 'choose') ref.current?.select(options.findIndex(option => option.value === action.option), 'voice'); } });
  return <OptionTiles {...props} ref={mergeRefs(ref, props.ref)} />;
}

/**
 * A stepper as a number control: "set the quantity to 3", "one more", "a bit less". "Up" or "down" without an amount moves by one.
 * The number speaks in the stepper's own units, from `min` to `max`.
 */
export function VoiceStepper({ voiceId, voiceLabel, voiceAliases, unit, ...props }: StepperProps & VoiceProps & { unit?: string | [string, string] }) {
  const ref = useRef<Kit.Stepper>(null);
  const range: ControlRange = { min: props.min, max: props.max, step: 1, nudge: 1, unit: typeof unit === 'string' ? unit : unit?.[1] };
  useVoiceControl({ id: voiceId, kind: 'slider', label: voiceLabel ?? props.title, aliases: voiceAliases, range,
    highlight: markedByVoice(ref),
    read: () => stateOf(ref.current, props, ref.current?.value ?? props.value),
    perform: action => { if (action.type === 'set') ref.current?.set(action.value, 'voice'); } });
  return <Stepper {...props} unit={unit} ref={mergeRefs(ref, props.ref)} />;
}

/**
 * A step bar as go-to-step actions: one button per step, `voiceId-<step name>`, named by the step's own name, its number ("step 3",
 * "the third step") and the `stepAliases[i]` it is given ("back to the gift"). A step can be pressed only once reached and while
 * it is not the current one, as for a hand; voice then says why, with `stepWhy(i)` for a step not reached yet ("Choose a gift first").
 */
export function VoiceStepBar({ voiceId, stepAliases, stepWhy, ...props }: StepBarProps & { voiceId: string; stepAliases?: readonly (readonly string[])[]; stepWhy?(index: number): string | undefined }) {
  const ref = useRef<Kit.StepBar>(null);
  return <>
    {props.names.map((name, index) => <StepAction key={name} id={`${voiceId}-${slug(name)}`} label={name} aliases={stepAliases?.[index]} bar={ref} index={index} enabled={props.enabled} visible={props.visible}
      reachable={index <= Math.max(props.reached ?? props.current, props.current) && index !== props.current}
      why={index === props.current ? `You are on ${name} already` : index > Math.max(props.reached ?? props.current, props.current) ? stepWhy?.(index) ?? `${name} is not open yet` : undefined} />)}
    <StepBar {...props} ref={mergeRefs(ref, props.ref)} />
  </>;
}

function StepAction({ id, label, aliases, bar, index, enabled, visible, reachable, why }: { id: string; label: string; aliases?: readonly string[]; bar: { current: Kit.StepBar | null }; index: number; enabled?: boolean; visible?: boolean; reachable: boolean; why?: string }) {
  useVoiceControl({ id, kind: 'button', label, aliases, step: index + 1,
    highlight: markedByVoice(bar),
    read: () => ({ ...stateOf(bar.current, { enabled: (enabled ?? true) && (bar.current ? bar.current.canGo(index) : reachable), visible }), why }),
    perform: action => { if (action.type === 'activate') bar.current?.go(index, 'voice'); } });
  return null;
}
