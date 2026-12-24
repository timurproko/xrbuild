// What one Hands layer section (hands-postprocessing.js: Smoothing, Constraints or the hand mesh) tells its React card:
// whether the card shows, its title and badge, the switch, the settings the chosen plugin declares with what each
// shows, the status lines, and the callbacks a person's edits come back through. One section, one store; the
// controller publishes this and never looks the controls up in the page. The page (or the Apps dialog) that hosts the
// card adds its own part through `host`: the mesh colour and brightness, a skeleton layer's swatch, the Joint axes box.
import { flushSync } from 'react-dom';
import { createStore, type Store } from './store.ts';

/** A setting a plugin declares. */
export interface LayerSetting {
  key: string;
  label: string;
  type: 'boolean' | 'select' | 'number';
  hint?: string;
  options?: Array<{ value: string; label: string }>;
  min?: number;
  max?: number;
  step?: number;
}

/** One setting as shown: a number's text (a half-typed value stays as typed), its slider, a switch, and the problem with it. */
export interface LayerSettingView { text: string; slider: number | ''; checked: boolean; disabled: boolean; error: string }

/** What a control reports of itself: its text, its number and the browser's verdict on them. */
export interface LayerReading { text: string; number: number; checked: boolean; valid: boolean; message: string }

export interface LayerCallbacks {
  /** A setting's `input` event (being edited) and its `change` event (finished); Enter in a number finishes it too. */
  input(key: string, reading: LayerReading): void;
  change(key: string, reading: LayerReading): void;
  enter(key: string, reading: LayerReading): void;
  /** The layer's own switch. */
  toggle(on: boolean): void;
  remove(): void;
  install(): void;
  deliveryRetry(): void;
  retry(): void;
  discard(): void;
  /** The card's chevron. */
  collapse(): void;
  /** The card element, for the order drag that measures it. */
  card(element: HTMLElement | null): void;
}

/** What the page that hosts the card does with the controls only it can act on. */
export interface LayerHost {
  /** The mesh brightness, as typed or dragged (`commit` when finished). */
  brightness(text: string, commit: boolean): void;
  /** The mesh colour swatch, or a skeleton layer's swatch. */
  swatch(button: HTMLElement): void;
  axes(checked: boolean): void;
}

export interface LayerModel {
  kind: 'mesh' | 'correction';
  /** The skeleton layer's swatch id (`hands-correction-color`). */
  swatchId: string;
  /** The Constraints card draws the Joint axes box. */
  jointAxes: boolean;
  /** A layer is chosen: its card shows. */
  shown: boolean;
  title: string;
  prerequisite: boolean;
  off: boolean;
  badge: { label: string; tone: string; prerequisite: boolean; hidden: boolean };
  install: { hidden: boolean; disabled: boolean };
  deliveryRetry: { hidden: boolean; disabled: boolean };
  layerSwitch: { on: boolean; disabled: boolean; pending: boolean };
  collapsed: boolean;
  gripHidden: boolean;
  dragging: boolean;
  drop: '' | 'before' | 'after';
  /** The plugin's declared settings; changing the list rebuilds the controls. */
  settingsKey: string;
  settings: LayerSetting[];
  values: Record<string, LayerSettingView>;
  readiness: string;
  runtime: string;
  recovery: { message: string; discard: boolean; busy: boolean };
  /** The mesh card's colour and brightness. */
  appearance: { color: string; brightness: string };
  /** A skeleton layer's swatch colour. */
  swatch: { color: string };
  axes: { checked: boolean; disabled: boolean; tooltip: string };
  host: LayerHost;
  on: LayerCallbacks;
}

const none = () => {};
export const NO_LAYER_CALLBACKS: LayerCallbacks = { input: none, change: none, enter: none, toggle: none, remove: none, install: none, deliveryRetry: none, retry: none, discard: none, collapse: none, card: none };
export const NO_LAYER_HOST: LayerHost = { brightness: none, swatch: none, axes: none };

export const initialLayer = (kind: LayerModel['kind'], swatchId = 'hands-correction-color', jointAxes = false): LayerModel => ({
  kind, swatchId, jointAxes, shown: false, title: '', prerequisite: false, off: false, badge: { label: 'Ready', tone: 'ok', prerequisite: false, hidden: true },
  install: { hidden: true, disabled: false }, deliveryRetry: { hidden: true, disabled: true }, layerSwitch: { on: false, disabled: false, pending: false },
  collapsed: false, gripHidden: true, dragging: false, drop: '', settingsKey: '', settings: [], values: {}, readiness: '', runtime: '',
  recovery: { message: '', discard: false, busy: false }, appearance: { color: '#e8b796', brightness: '1' }, swatch: { color: '' },
  axes: { checked: false, disabled: true, tooltip: '' }, host: NO_LAYER_HOST, on: NO_LAYER_CALLBACKS,
});

export interface LayerStore {
  store: Store<LayerModel>;
  model(): LayerModel;
  /** Merges `patch` and draws before returning: the controller reads the result on its next line. */
  update(patch: Partial<LayerModel>): void;
}

export function createLayerStore(kind: LayerModel['kind'], swatchId?: string, jointAxes = false): LayerStore {
  const store = createStore<LayerModel>();
  store.publish(initialLayer(kind, swatchId, jointAxes));
  const model = () => store.getSnapshot().model!;
  return { store, model, update: patch => flushSync(() => store.publish({ ...model(), ...patch })) };
}
