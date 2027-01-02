/** @jsxRuntime automatic */
// Automatic JSX runtime here, so consumers compile this source the same without the repository's tsconfig.
import { useLayoutEffect, useRef, useImperativeHandle, type Ref, type ReactNode } from 'react';
import * as THREE from 'three';
import { useRuntime, useFrame } from '../../react/index.ts';
import * as Kit from '../index.ts';
import { useUiKitTheme } from './theme.tsx';

type Detail = Record<string, unknown>;
type Handler = (detail: Detail) => void;
type Owned = THREE.Object3D & { dispose(): void; setTheme(theme: Kit.UiKitThemeSelection): void };
export interface ComponentProps<T> extends Kit.ThemeOptions {
  ref?: Ref<T>;
  children?: ReactNode;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: number | [number, number, number];
  visible?: boolean;
  enabled?: boolean;
  interactive?: boolean;
  compact?: boolean;
  /** Distance (metres) from the control's centre down to its title, so controls in a row can share one title line. */
  titleOffset?: number;
  /** Puts the title above the control's left edge and its value (the status line) above the right edge, instead of under it. */
  titleAbove?: boolean;
  /** Construction-time customization; use a key to construct a different instance. */
  configure?: (object: T) => void;
  onClick?: Handler;
  onRelease?: Handler;
  onChange?: Handler;
  onGrab?: Handler;
  onRotate?: Handler;
  onOpen?: Handler;
  onClose?: Handler;
  onAction?: Handler;
}
const events = ['click', 'release', 'change', 'grab', 'rotate', 'open', 'close', 'action'] as const;
const eventProp = (name: typeof events[number]) => `on${name[0].toUpperCase()}${name.slice(1)}` as keyof ComponentProps<Owned>;

/** Adapter ownership is independent of default mesh construction and of the SDK input state machine. */
function useObject<T extends Owned>(create: () => T, props: ComponentProps<T>, update?: (object: T) => void) {
  const app = useRuntime();
  const theme = useUiKitTheme(props.theme);
  const host = useRef<THREE.Group>(null);
  const object = useRef<T | null>(null);
  const latest = useRef(props);
  const updateRef = useRef(update);
  useLayoutEffect(() => { latest.current = props; updateRef.current = update; });
  useLayoutEffect(() => {
    if (app.runtime.icon) return;
    const owned = create();
    owned.setTheme(theme);
    object.current = owned;
    host.current!.add(owned);
    props.configure?.(owned);
    if (props.visible !== undefined) owned.visible = props.visible;
    if (owned instanceof Kit.Control) {
      if (props.compact) owned.title.visible = owned.status.visible = false;
      if (props.titleOffset !== undefined) owned.setTitleOffset(props.titleOffset);
      if (props.titleAbove !== undefined) owned.setTitleLayout(props.titleAbove ? 'above' : 'below');
      owned.setEnabled(props.enabled ?? true);
    }
    updateRef.current?.(owned);
    const off = owned instanceof Kit.Control ? events.map(name => owned.subscribe(name, detail => {
      const handler = latest.current[eventProp(name)] as Handler | undefined;
      handler?.(detail);
    })) : [];
    if (owned instanceof Kit.Control && props.interactive !== false) owned.attach(app.runtime.interaction);
    return () => {
      object.current = null;
      for (const unsubscribe of off) unsubscribe();
      owned.dispose();
    };
    // Construction-only inputs intentionally do not recreate a held control on a callback render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [app]);
  useLayoutEffect(() => {
    const owned = object.current;
    if (!owned) return;
    owned.setTheme(theme);
    if (props.visible !== undefined) owned.visible = props.visible;
    if (owned instanceof Kit.Control) {
      owned.setEnabled(props.enabled ?? true);
      if (props.interactive === false) owned.detach();
      else owned.attach(app.runtime.interaction);
      if (props.compact !== undefined) owned.title.visible = owned.status.visible = !props.compact;
      if (props.titleOffset !== undefined) owned.setTitleOffset(props.titleOffset);
      if (props.titleAbove !== undefined) owned.setTitleLayout(props.titleAbove ? 'above' : 'below');
    }
    updateRef.current?.(owned);
  });
  useImperativeHandle(props.ref, () => object.current!, [app]);
  useFrame(({ deltaSeconds }) => {
    const owned = object.current;
    if (owned instanceof Kit.Control) owned.update(Math.min(0.1, deltaSeconds));
  });
  return host;
}
function Adapter<T extends Owned>({ create, apply, ...props }: ComponentProps<T> & {create: () => T; apply?: (object: T) => void}) {
  const host = useObject(create, props, apply);
  return <group ref={host} position={props.position} rotation={props.rotation} scale={props.scale} visible={props.visible}>{props.children}</group>;
}
export type ButtonProps = ComponentProps<Kit.Button> & Kit.ButtonOptions;
export function Button(props: ButtonProps) { return <Adapter {...props} create={() => new Kit.Button(props)} />; }
export type SwitchProps = ComponentProps<Kit.Switch> & { title: string; initialOn?: boolean };
export function Switch(props: SwitchProps) { return <Adapter {...props} create={() => new Kit.Switch(props.title, props.initialOn)} />; }
export type SegmentedProps = ComponentProps<Kit.Segmented> & { title: string; options: string[]; initialIndex?: number; latchSelected?: boolean; reselectIndex?: number };
export function Segmented(props: SegmentedProps) { return <Adapter {...props} create={() => new Kit.Segmented(props.title, props.options, props.initialIndex, props)} />; }
export type SliderProps = ComponentProps<Kit.Slider> & Kit.SliderOptions;
export function Slider(props: SliderProps) { return <Adapter {...props} create={() => new Kit.Slider(props)} />; }
export type DialProps = ComponentProps<Kit.Dial> & { title: string };
export function Dial(props: DialProps) { return <Adapter {...props} create={() => new Kit.Dial(props.title)} />; }
export type TrackballProps = ComponentProps<Kit.Trackball> & { title: string; radius: number; axis?: Kit.Trackball['axis'] };
export function Trackball(props: TrackballProps) { return <Adapter {...props} create={() => new Kit.Trackball(props.title, props.radius)} apply={object => { if (props.axis !== undefined) object.axis = props.axis; }} />; }
export type DialogProps = ComponentProps<Kit.Dialog> & Kit.DialogOptions & { open?: boolean; closeButtonVisible?: boolean };
export function Dialog(props: DialogProps) {
  const declared = useRef<{ object: Kit.Dialog; open: boolean | undefined } | null>(null);
  return <Adapter {...props} create={() => new Kit.Dialog(props)} apply={object => {
  if (props.open !== undefined && (declared.current?.object !== object || declared.current.open !== props.open)) props.open ? object.open() : object.close();
  declared.current = { object, open: props.open };
  if (props.closeButtonVisible !== undefined) { object.closeButton.visible = props.closeButtonVisible; if (!props.closeButtonVisible) object.closeButton.setEnabled(false); }
}} />; }
export type LabelProps = ComponentProps<Kit.Label> & Kit.LabelOptions & { text: string };
export function Label(props: LabelProps) { return <Adapter {...props} create={() => new Kit.Label(props.text, props)} apply={object => object.set(props.text, props.color)} />; }
export type IconProps = ComponentProps<Kit.Icon> & Kit.IconOptions & { icon: Kit.IconNode };
export function Icon(props: IconProps) { return <Adapter {...props} create={() => new Kit.Icon(props.icon, props)} apply={object => object.set(props.icon, props.color)} />; }
export type GlassEdgeProps = ComponentProps<Kit.GlassEdge> & Kit.GlassEdgeOptions;
export function GlassEdge(props: GlassEdgeProps) { return <Adapter {...props} create={() => new Kit.GlassEdge(props)} />; }

export type BoardOptions = Kit.BoardOptions;
export type BoardProps = ComponentProps<Kit.Board> & BoardOptions;
export function Board(props: BoardProps) { return <Adapter {...props} create={() => new Kit.Board(props)} />; }

/** A frosted content block: title, wrapped body and action buttons (onAction gets { index, text }). Fixed at construction but its text. */
export type GlassCardProps = ComponentProps<Kit.GlassCard> & Kit.GlassCardOptions;
export function GlassCard(props: GlassCardProps) {
  return <Adapter {...props} create={() => new Kit.GlassCard(props)} apply={object => object.setText(props.text)} />;
}

/**
 * A text field. `value` is controlled: the app sets it and learns of typing through onChange `{ value, source }`. onOpen and
 * onClose fire as it gains and loses focus; onAction `{ type: 'next' | 'end' }` when Tab or Enter leaves it. `partial`
 * is words still being heard (grey), `dictating` shows the dictating hint and `error` a red line. Width, lines, title and
 * placeholder are fixed at construction.
 */
export type TextFieldProps = ComponentProps<Kit.TextField> & Kit.TextFieldOptions & { value?: string; partial?: string; dictating?: boolean; error?: string; highlighted?: boolean };
export function TextField(props: TextFieldProps) {
  return <Adapter {...props} create={() => new Kit.TextField(props)} apply={object => {
    if (props.value !== undefined && props.value !== object.value) object.setValue(props.value);
    if (props.dictating !== undefined && props.dictating !== object.dictating) object.setDictating(props.dictating);
    if (props.partial !== undefined && props.partial !== object.partial) object.setPartial(props.partial);
    if (props.error !== undefined && props.error !== object.error) object.setError(props.error);
    if (props.highlighted !== undefined) object.setHighlighted(props.highlighted);
  }} />;
}

/**
 * The on-screen keyboard: it shows tilted while a text field has the focus in a headset session (never on a desktop, unless
 * `showWhen="field"`), and types into that field. Place it under the voice pill. onClick is not used; onChange is not fired.
 */
export type KeyboardProps = ComponentProps<Kit.Keyboard> & Omit<Kit.KeyboardOptions, 'presenting'>;
export function Keyboard(props: KeyboardProps) {
  const app = useRuntime();
  return <Adapter {...props} create={() => new Kit.Keyboard({ ...props, presenting: () => app.runtime.presenting })} />;
}

/** Round colour chips, one picked (`initialIndex`, or `value` to follow the app). onChange gets `{ index, value, source }`. Items are fixed at construction. */
export type SwatchesProps = ComponentProps<Kit.Swatches> & { title: string; items: readonly Kit.SwatchItem[]; initialIndex?: number; value?: string };
export function Swatches(props: SwatchesProps) {
  return <Adapter {...props} create={() => new Kit.Swatches(props.title, props.items, props.initialIndex, props)} apply={object => {
    const at = props.value === undefined ? -1 : props.items.findIndex(item => item.value === props.value);
    if (at >= 0) object.select(at, 'code');
  }} />;
}

/** Large cards with a turning model, a name and a caption, none or one picked (`initialIndex`, or `value`). onChange gets `{ index, value, source }`. */
export type OptionTilesProps = ComponentProps<Kit.OptionTiles> & { title: string; items: readonly Kit.OptionTile[]; initialIndex?: number; value?: string };
export function OptionTiles(props: OptionTilesProps) {
  return <Adapter {...props} create={() => new Kit.OptionTiles(props.title, props.items, props.initialIndex, props)} apply={object => {
    const at = props.value === undefined ? -1 : props.items.findIndex(item => item.value === props.value);
    if (at >= 0) object.select(at, 'code');
  }} />;
}

/** Numbered steps: `current` is lit, steps up to `reached` show a check and go back when pressed (onChange `{ index, source }`), later ones stay disabled; `lockAtEnd` shuts them all once the last step is current. Names and `lockAtEnd` are fixed at construction. */
export type StepBarProps = ComponentProps<Kit.StepBar> & Kit.StepBarOptions & { names: readonly string[]; current: number; reached?: number };
export function StepBar(props: StepBarProps) {
  return <Adapter {...props} create={() => new Kit.StepBar(props.names, props)} apply={object => object.set(props.current, props.reached)} />;
}

/** A whole number with minus and plus, kept between `min` and `max`. `value` follows the app; onChange gets `{ value, source }`. */
export type StepperProps = ComponentProps<Kit.Stepper> & { title: string; value: number; min: number; max: number };
export function Stepper(props: StepperProps) {
  return <Adapter {...props} create={() => new Kit.Stepper(props.title, props.value, props.min, props.max, props)} apply={object => object.set(props.value, 'code')} />;
}
