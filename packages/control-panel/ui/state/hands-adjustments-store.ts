// What one Hands adjustment editor (hands-adjustments.js) tells its React form and tab strip: the model of every control
// (what it shows, whether it is valid), the tabs and the Retry block, and the callbacks a person's edit comes back
// through. One editor, one store: the Hands page and each Apps dialog mount their own. The controller publishes and
// reads this; it never looks the controls up in the page.
import { flushSync } from 'react-dom';
import { createStore, type Store } from './store.ts';

export type AdjustKind = 'number' | 'checkbox' | 'color';
export interface AdjustFieldSpec {
  key: string;
  kind: AdjustKind;
  section: 'geometry' | 'appearance';
  /** What the control is called, in its accessible name and in a conflict message. */
  label: string;
  min?: number;
  max?: number;
  step?: number;
  /** The colour (by key) drawn as a swatch beside this number. */
  swatch?: string;
  /** Whether the form draws a control for it; the mesh colour and brightness are edited from the Layers card. */
  listed: boolean;
}

const number = (section: AdjustFieldSpec['section'], key: string, label: string, min: number, max: number, step: number, swatch?: string): AdjustFieldSpec => ({ key, kind: 'number', section, label, min, max, step, swatch, listed: true });
const check = (key: string, label: string): AdjustFieldSpec => ({ key, kind: 'checkbox', section: 'appearance', label, listed: true });
const color = (key: string, label: string, listed = true): AdjustFieldSpec => ({ key, kind: 'color', section: 'appearance', label, listed });
/** Every value the editor saves with a preset, in the order the form lists them. */
export const ADJUST_FIELDS: readonly AdjustFieldSpec[] = [
  number('geometry', 'offsetMm.x', 'X (mm)', -150, 150, 1), number('geometry', 'offsetMm.y', 'Y (mm)', -150, 150, 1), number('geometry', 'offsetMm.z', 'Z (mm)', -150, 150, 1),
  number('geometry', 'sizeFactor', 'Size', 0.5, 1.5, 0.01),
  check('appearance.showJoints', 'Joints'), check('appearance.showBones', 'Bones'), check('appearance.showPinchGrabIndicator', 'Pinch/grab'),
  number('appearance', 'appearance.jointDiameterMm', 'Joint diameter (mm)', 1, 40, 1, 'appearance.jointColorLinear'), color('appearance.jointColorLinear', 'Joint color'),
  number('appearance', 'appearance.boneDiameterMm', 'Bone diameter (mm)', 1, 30, 1, 'appearance.boneColorLinear'), color('appearance.boneColorLinear', 'Bone color'),
  number('appearance', 'appearance.opacity', 'Skeleton opacity', 0, 1, 0.001), number('appearance', 'appearance.shininess', 'Skeleton shininess', 0, 1, 0.01),
  number('appearance', 'appearance.indicatorDiameterMm', 'Indicator diameter (mm)', 1, 60, 1, 'appearance.indicatorColorLinear'), color('appearance.indicatorColorLinear', 'Indicator color'),
  number('appearance', 'appearance.indicatorOpacity', 'Indicator opacity', 0, 1, 0.01),
  color('appearance.meshColorLinear', 'Mesh color', false), { ...number('appearance', 'appearance.meshBrightness', 'Mesh brightness', 0, 2, 0), listed: false },
];
export const adjustField = (key: string): AdjustFieldSpec => ADJUST_FIELDS.find(spec => spec.key === key)!;

/** The ids the Hands page's tab strip and the editor's panels share: the page strip is drawn by the page, the panels by the editor. */
export const HANDS_PAGE_PREFIX = 'hands-adjustments-page';

/** What a control reports of itself: its text, its number and the browser's verdict on them. */
export interface AdjustReading { text: string; number: number; checked: boolean; valid: boolean; message: string }

/** One control as shown: the number field's text (a half-typed value stays as typed), the slider, a checkbox, or a colour as `#rrggbb` in `text`. */
export interface AdjustFieldView { text: string; slider: number | ''; checked: boolean; error: string }

export interface AdjustExtraTab { key: string; label: string; /** The tab it follows. */ after: string; panelId: string }
export interface AdjustDisplayChoice { key: string; label: string; ready: boolean; checked: boolean; hint?: string }

export interface AdjustmentsModel {
  /** The ids of the editor's tabs and panels start with it: `${prefix}-tab-geometry`, `${prefix}-panel-geometry`. On the Hands page they are the page's own prefix. */
  prefix: string;
  /** The values are loaded; until then every control is disabled and empty. */
  ready: boolean;
  /** The selected tab of an editor with its own strip (the dialog); the page's selected tab is the page's. */
  tab: string;
  extraTabs: AdjustExtraTab[];
  dots: Record<string, { dot: 'warning' | 'neutral'; label: string } | undefined>;
  fields: Record<string, AdjustFieldView>;
  /** The skeleton's own options are dimmed and inert while the skeleton is not displayed. */
  skeletonOn: boolean;
  /** The dialog's Display switches, drawn at the top of the Display tab (the page draws its own there). */
  display: AdjustDisplayChoice[] | null;
  recovery: { visible: boolean; text: string; discard: boolean; busy: boolean };
  colorMenu: { open: boolean; x: number; y: number; serial: number };
  on: AdjustmentsCallbacks;
}

export interface AdjustmentsCallbacks {
  /** A control's `input` event (a number or checkbox being edited, a slider moving) and its `change` event (finished). */
  input(key: string, reading: AdjustReading, source: 'field' | 'slider'): void;
  change(key: string, reading: AdjustReading, source: 'field' | 'slider'): void;
  /** Enter in a field finishes it. */
  enter(key: string, reading: AdjustReading): void;
  swatch(key: string, button: HTMLElement): void;
  colorMenu(key: string, button: HTMLElement, at: { x: number; y: number }): void;
  colorAction(action: 'copy' | 'paste'): void;
  hideColorMenu(restoreFocus?: boolean): void;
  retry(): void;
  discard(): void;
  selectTab(key: string): void;
  /** The tab strip put its saved order back; the first tab is the one a dialog opens on. */
  ordered(keys: string[]): void;
  display(key: string, on: boolean): void;
}

const none = () => {};
export const NO_ADJUSTMENT_CALLBACKS: AdjustmentsCallbacks = { input: none, change: none, enter: none, swatch: none, colorMenu: none, colorAction: none, hideColorMenu: none, retry: none, discard: none, selectTab: none, ordered: none, display: none };

const EMPTY_FIELD: AdjustFieldView = { text: '', slider: '', checked: false, error: '' };
export const emptyAdjustFields = (): Record<string, AdjustFieldView> => Object.fromEntries(ADJUST_FIELDS.map(spec => [spec.key, { ...EMPTY_FIELD }]));

export const initialAdjustments = (prefix: string): AdjustmentsModel => ({
  prefix, ready: false, tab: 'geometry', extraTabs: [], dots: {}, fields: emptyAdjustFields(), skeletonOn: true, display: null,
  recovery: { visible: false, text: '', discard: false, busy: false }, colorMenu: { open: false, x: 0, y: 0, serial: 0 }, on: NO_ADJUSTMENT_CALLBACKS,
});

export interface AdjustmentsStore {
  store: Store<AdjustmentsModel>;
  model(): AdjustmentsModel;
  /** Merges `patch` and draws before returning: the controller reads the result on its next line. */
  update(patch: Partial<AdjustmentsModel>): void;
  /** For a call made while React is drawing (an effect), where a synchronous draw is not allowed. */
  updateLater(patch: Partial<AdjustmentsModel>): void;
}

export function createAdjustmentsStore(prefix: string): AdjustmentsStore {
  const store = createStore<AdjustmentsModel>();
  store.publish(initialAdjustments(prefix));
  const model = () => store.getSnapshot().model!;
  return {
    store, model,
    update: patch => flushSync(() => store.publish({ ...model(), ...patch })),
    updateLater: patch => store.publish({ ...model(), ...patch }),
  };
}
