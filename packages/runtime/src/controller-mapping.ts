// Controller mapping: what each input of a tracked controller does, as plain data. The runtime knows a few core
// actions (press, grab, step, panel placement); any other action id is the app's own and reaches the app as an
// action event. Nothing here knows a physical button's meaning: the default mapping is data like any other.

export type ControllerHand = 'left' | 'right';
export type ControllerInputKind = 'button' | 'axis';

export interface ControllerInputInfo {
  readonly id: string;
  readonly kind: ControllerInputKind;
  /** the hands whose controller has this input */
  readonly hands: readonly ControllerHand[];
  readonly label: string;
}

const BOTH: readonly ControllerHand[] = ['left', 'right'];

/** Every input a mapping can bind, in the order a settings screen lists them. */
export const CONTROLLER_INPUTS = [
  { id: 'trigger', kind: 'button', hands: BOTH, label: 'Trigger' },
  { id: 'squeeze', kind: 'button', hands: BOTH, label: 'Grip' },
  { id: 'thumbstick-up', kind: 'button', hands: BOTH, label: 'Thumbstick up' },
  { id: 'thumbstick-down', kind: 'button', hands: BOTH, label: 'Thumbstick down' },
  { id: 'thumbstick-left', kind: 'button', hands: BOTH, label: 'Thumbstick left' },
  { id: 'thumbstick-right', kind: 'button', hands: BOTH, label: 'Thumbstick right' },
  { id: 'thumbstick-click', kind: 'button', hands: BOTH, label: 'Thumbstick click' },
  { id: 'button-a', kind: 'button', hands: ['right'], label: 'A' },
  { id: 'button-b', kind: 'button', hands: ['right'], label: 'B' },
  { id: 'button-x', kind: 'button', hands: ['left'], label: 'X' },
  { id: 'button-y', kind: 'button', hands: ['left'], label: 'Y' },
  { id: 'menu', kind: 'button', hands: BOTH, label: 'Menu' },
  { id: 'thumbstick-x', kind: 'axis', hands: BOTH, label: 'Thumbstick left/right' },
  { id: 'thumbstick-y', kind: 'axis', hands: BOTH, label: 'Thumbstick down/up' },
] as const satisfies readonly ControllerInputInfo[];

export type ControllerInput = (typeof CONTROLLER_INPUTS)[number]['id'];
export type ControllerButtonInput = Extract<(typeof CONTROLLER_INPUTS)[number], { kind: 'button' }>['id'];
export type ControllerAxisInput = Extract<(typeof CONTROLLER_INPUTS)[number], { kind: 'axis' }>['id'];

export interface CoreControllerActionInfo {
  readonly id: string;
  /** `button`: bound to button inputs; `axis`: bound to axis inputs; `any`: either (none) */
  readonly kind: ControllerInputKind | 'any';
  /** a held action lasts while its input is down; the others act once per press (step actions repeat while held) */
  readonly held: boolean;
  readonly label: string;
}

/** The actions the runtime itself performs. Any other action id is an app action. */
export const CORE_CONTROLLER_ACTIONS = [
  { id: 'press', kind: 'button', held: true, label: 'Press and drag the target under the ray' },
  { id: 'grab', kind: 'button', held: true, label: 'Grab a movable object under the ray' },
  { id: 'step-up', kind: 'button', held: false, label: 'Step the slider, dial or option under the ray up' },
  { id: 'step-down', kind: 'button', held: false, label: 'Step the slider, dial or option under the ray down' },
  { id: 'recenter-panel', kind: 'button', held: false, label: 'Place the panel in front of you again' },
  { id: 'move-panel', kind: 'axis', held: false, label: 'Move the panel nearer or farther' },
  { id: 'none', kind: 'any', held: false, label: 'Nothing' },
] as const satisfies readonly CoreControllerActionInfo[];

export type CoreControllerAction = (typeof CORE_CONTROLLER_ACTIONS)[number]['id'];
/** A core action, or an app action id (see APP_ACTION_ID). */
export type ControllerActionId = CoreControllerAction | (string & {});

/** An app action id: a letter, then letters, digits, `.`, `-`, `_` or `:`; at most 64 characters; not a core id. */
export const APP_ACTION_ID = /^[A-Za-z][A-Za-z0-9._:-]{0,63}$/;

export type ControllerBindings = Partial<Record<ControllerInput, ControllerActionId>>;

/** What each controller input does, per hand. An input left out does nothing. JSON-serialisable. */
export interface ControllerMapping {
  version: 1;
  name: string;
  bindings: { left: ControllerBindings; right: ControllerBindings };
}

/**
 * The default, equal to the Default controller mapping schema: on both controllers the trigger presses and drags and
 * the grip grabs; the right thumbstick steps the control under the ray; the left thumbstick moves the panel nearer or
 * farther and its press places the panel in front of you again.
 */
export const DEFAULT_CONTROLLER_MAPPING: Readonly<ControllerMapping> = deepFreeze({
  version: 1,
  name: 'Default',
  bindings: {
    left: { trigger: 'press', squeeze: 'grab', 'thumbstick-y': 'move-panel', 'thumbstick-click': 'recenter-panel' },
    right: {
      trigger: 'press', squeeze: 'grab',
      'thumbstick-up': 'step-up', 'thumbstick-right': 'step-up', 'thumbstick-down': 'step-down', 'thumbstick-left': 'step-down',
    },
  },
});

const INPUTS = new Map<string, ControllerInputInfo>(CONTROLLER_INPUTS.map((i) => [i.id, i]));
const CORE = new Map<string, CoreControllerActionInfo>(CORE_CONTROLLER_ACTIONS.map((a) => [a.id, a]));

export const isCoreControllerAction = (id: string): id is CoreControllerAction => CORE.has(id);
export const controllerInputInfo = (id: string): ControllerInputInfo | undefined => INPUTS.get(id);
/** The inputs a hand's controller has. */
export const controllerInputsFor = (hand: ControllerHand): ControllerInputInfo[] => CONTROLLER_INPUTS.filter((i) => (i.hands as readonly string[]).includes(hand));

/**
 * Validates a mapping (an object, or its JSON text) and returns a fresh copy. Throws an Error naming the offending
 * path (for example `bindings.left.button-a`) when it is not a valid mapping.
 */
export function parseControllerMapping(value: unknown): ControllerMapping {
  const data = typeof value === 'string' ? parseJson(value) : value;
  const fail = (path: string, why: string): never => { throw new Error(`Invalid controller mapping at ${path}: ${why}`); };
  if (!isObject(data)) fail('(root)', 'expected an object');
  const m = data as Record<string, unknown>;
  if (m.version !== 1) fail('version', 'expected 1');
  if (typeof m.name !== 'string') fail('name', 'expected a string');
  if (!isObject(m.bindings)) fail('bindings', 'expected an object with left and right');
  const bindings = m.bindings as Record<string, unknown>;
  for (const key of Object.keys(bindings)) if (key !== 'left' && key !== 'right') fail(`bindings.${key}`, 'expected left or right');
  const out: ControllerMapping = { version: 1, name: m.name as string, bindings: { left: {}, right: {} } };
  for (const hand of ['left', 'right'] as const) {
    const raw = bindings[hand] ?? {};
    if (!isObject(raw)) fail(`bindings.${hand}`, 'expected an object');
    for (const [input, action] of Object.entries(raw as Record<string, unknown>)) {
      const path = `bindings.${hand}.${input}`;
      const info = INPUTS.get(input);
      if (!info) fail(path, 'unknown input');
      if (!(info!.hands as readonly string[]).includes(hand)) fail(path, `the ${hand} controller has no ${input}`);
      if (typeof action !== 'string') fail(path, 'expected an action id');
      const core = CORE.get(action as string);
      if (core) {
        if (core.kind !== 'any' && core.kind !== info!.kind) fail(path, `${action} is a ${core.kind} action and ${input} is a ${info!.kind} input`);
      } else if (!APP_ACTION_ID.test(action as string)) fail(path, `${JSON.stringify(action)} is not a core action or a valid app action id`);
      out.bindings[hand][input as ControllerInput] = action as string;
    }
  }
  return out;
}

/** The action an input of a hand is bound to (`none` when unbound). A controller of unknown hand uses the right's. */
export function boundAction(mapping: ControllerMapping, hand: ControllerHand | 'none', input: ControllerInput): ControllerActionId {
  return mapping.bindings[hand === 'left' ? 'left' : 'right'][input] ?? 'none';
}

function parseJson(text: string): unknown {
  try { return JSON.parse(text); } catch (e) { throw new Error(`Invalid controller mapping at (root): ${(e as Error).message}`); }
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function deepFreeze<T>(o: T): T {
  if (isObject(o)) for (const v of Object.values(o)) deepFreeze(v);
  return Object.freeze(o);
}
