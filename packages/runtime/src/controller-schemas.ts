// Controller mapping schemas: the built-in schemas a person can choose for an app, the editor slots a settings screen
// shows over the controller inputs, and the validation the runtime and the control panel share. A schema's bindings
// are a ControllerMapping's bindings; the editor never stores anything the runtime does not read.

import {
  APP_ACTION_ID, DEFAULT_CONTROLLER_MAPPING, isCoreControllerAction, parseControllerMapping,
  type ControllerBindings, type ControllerHand, type ControllerInput, type ControllerMapping,
} from './controller-mapping.ts';

export type SchemaBindings = ControllerMapping['bindings'];

export interface ControllerSchema {
  readonly id: string;
  readonly name: string;
  /** the schema it was duplicated from (information only) */
  readonly basedOn?: string;
  readonly bindings: SchemaBindings;
}

/** An action an app declares in `app.json` `controllerActions`. */
export interface AppControllerAction {
  id: string;
  label: string;
  kind: 'button' | 'axis';
}

/** The id of a user schema: `c-` and a UUID. */
export const USER_SCHEMA_ID = /^c-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** The longest schema or app action label. */
export const CONTROLLER_LABEL_MAX = 40;
/** The most app actions one app declares. */
export const APP_ACTIONS_MAX = 32;

const FACE_MIRROR: Partial<Record<ControllerInput, ControllerInput>> = {
  'button-a': 'button-x', 'button-x': 'button-a', 'button-b': 'button-y', 'button-y': 'button-b',
};

/** Swaps the hands, A with X and B with Y. A left menu binding has no counterpart (the right one is the system's). */
export function mirrorBindings(bindings: SchemaBindings): SchemaBindings {
  const side = (from: ControllerBindings): ControllerBindings => {
    const out: ControllerBindings = {};
    for (const [input, action] of Object.entries(from) as [ControllerInput, string][]) {
      if (input === 'menu') continue;
      out[FACE_MIRROR[input] ?? input] = action;
    }
    return out;
  };
  return { left: side(bindings.right), right: side(bindings.left) };
}

const freeze = <T>(o: T): T => {
  if (o && typeof o === 'object') { for (const v of Object.values(o)) freeze(v); Object.freeze(o); }
  return o;
};
const copyBindings = (b: SchemaBindings): SchemaBindings => ({ left: { ...b.left }, right: { ...b.right } });

/** The schemas every workspace has. They are never stored, renamed, edited or deleted. */
export const BUILT_IN_SCHEMAS: readonly ControllerSchema[] = freeze([
  { id: 'default', name: 'Default', bindings: copyBindings(DEFAULT_CONTROLLER_MAPPING.bindings) },
  { id: 'left-handed', name: 'Left-handed mirror', bindings: mirrorBindings(DEFAULT_CONTROLLER_MAPPING.bindings) },
  { id: 'trigger-only', name: 'Trigger only', bindings: { left: { trigger: 'press' }, right: { trigger: 'press' } } },
]);

export const DEFAULT_SCHEMA_ID = 'default';
export const isBuiltInSchemaId = (id: string): boolean => BUILT_IN_SCHEMAS.some((s) => s.id === id);
export const builtInSchema = (id: string): ControllerSchema | undefined => BUILT_IN_SCHEMAS.find((s) => s.id === id);
/** A built-in id or a well-formed user schema id. */
export const isControllerSchemaId = (id: unknown): id is string => typeof id === 'string' && (isBuiltInSchemaId(id) || USER_SCHEMA_ID.test(id));

/** One way to set an editor slot: the inputs it binds (the slot's other inputs are cleared). */
export interface SlotChoice {
  readonly id: string;
  readonly label: string;
  readonly writes: ControllerBindings;
}

export interface ControllerSlot {
  readonly id: string;
  readonly hand: ControllerHand;
  /** `reserved`: shown, never editable */
  readonly kind: 'button' | 'axis' | 'reserved';
  readonly label: string;
  /** every input the slot covers; a choice clears those it does not write */
  readonly inputs: readonly ControllerInput[];
  /** the input an app action of the slot's kind is bound to */
  readonly appInput: ControllerInput | null;
  /** the core choices, in menu order, `none` last */
  readonly choices: readonly SlotChoice[];
}

const BUTTON_CHOICES: readonly (readonly [string, string])[] = [
  ['press', 'Press / drag'], ['grab', 'Grab'], ['step-up', 'Step value up'], ['step-down', 'Step value down'],
  ['recenter-panel', 'Recenter panel'],
];
/** The editor-only choice that writes a thumbstick's direction buttons as step-up and step-down. */
export const STEP_CHOICE = 'step';
const NONE: SlotChoice = freeze({ id: 'none', label: 'None', writes: {} });

function buttonSlot(hand: ControllerHand, id: string, label: string, input: ControllerInput): ControllerSlot {
  return { id, hand, kind: 'button', label, inputs: [input], appInput: input,
    choices: [...BUTTON_CHOICES.map(([action, l]) => ({ id: action, label: l, writes: { [input]: action } })), NONE] };
}

function stickSlot(hand: ControllerHand, vertical: boolean): ControllerSlot {
  const [plus, minus, axis] = vertical
    ? ['thumbstick-up', 'thumbstick-down', 'thumbstick-y'] as const
    : ['thumbstick-right', 'thumbstick-left', 'thumbstick-x'] as const;
  const choices: SlotChoice[] = [{ id: STEP_CHOICE, label: 'Step value', writes: { [plus]: 'step-up', [minus]: 'step-down' } }];
  if (vertical) choices.push({ id: 'move-panel', label: 'Panel nearer / farther', writes: { [axis]: 'move-panel' } });
  choices.push(NONE);
  return { id: vertical ? 'stick-vertical' : 'stick-horizontal', hand, kind: 'axis',
    label: vertical ? 'Thumbstick up / down' : 'Thumbstick left / right', inputs: [plus, minus, axis], appInput: axis, choices };
}

function slotsFor(hand: ControllerHand): ControllerSlot[] {
  const left = hand === 'left';
  const slots = [
    buttonSlot(hand, 'trigger', 'Trigger', 'trigger'),
    buttonSlot(hand, 'squeeze', 'Grip', 'squeeze'),
    stickSlot(hand, true),
    stickSlot(hand, false),
    buttonSlot(hand, 'stick-press', 'Thumbstick press', 'thumbstick-click'),
    buttonSlot(hand, 'face-upper', left ? 'Y button' : 'B button', left ? 'button-y' : 'button-b'),
    buttonSlot(hand, 'face-lower', left ? 'X button' : 'A button', left ? 'button-x' : 'button-a'),
  ];
  slots.push(left
    ? buttonSlot(hand, 'menu', 'Menu button', 'menu')
    : { id: 'system', hand, kind: 'reserved', label: 'System button', inputs: ['menu'], appInput: null, choices: [] });
  return slots;
}

/** The editor slots of both controllers, left first, in the order a settings screen lists them. */
export const CONTROLLER_SLOTS: readonly ControllerSlot[] = freeze([...slotsFor('left'), ...slotsFor('right')]);

export const controllerSlot = (hand: ControllerHand, id: string): ControllerSlot | undefined =>
  CONTROLLER_SLOTS.find((s) => s.hand === hand && s.id === id);

/** The app actions a slot offers: those of its kind. */
export function slotAppActions(slot: ControllerSlot, actions: readonly AppControllerAction[]): AppControllerAction[] {
  return slot.kind === 'reserved' ? [] : actions.filter((a) => a.kind === slot.kind);
}

/**
 * What a slot is set to: a core choice id, an app action id (bound on the slot's app input alone), `none`, or `mixed`
 * when its inputs hold anything else (a hand-edited file or an app-set mapping).
 */
export function slotValue(bindings: SchemaBindings, slot: ControllerSlot): string {
  const side = bindings[slot.hand];
  const held = slot.inputs.filter((i) => side[i] !== undefined && side[i] !== 'none');
  if (held.length === 0) return 'none';
  for (const choice of slot.choices) {
    const keys = Object.keys(choice.writes) as ControllerInput[];
    if (keys.length === held.length && keys.every((k) => side[k] === choice.writes[k])) return choice.id;
  }
  if (slot.appInput && held.length === 1 && held[0] === slot.appInput && !isCoreControllerAction(side[slot.appInput]!)) return side[slot.appInput]!;
  return 'mixed';
}

/** Returns new bindings with one slot set to a core choice id or an app action id. Throws for a reserved slot. */
export function setSlotValue(bindings: SchemaBindings, slot: ControllerSlot, value: string): SchemaBindings {
  if (slot.kind === 'reserved') throw new Error(`${slot.hand} ${slot.label} is reserved`);
  const out = copyBindings(bindings);
  const side = out[slot.hand];
  for (const input of slot.inputs) delete side[input];
  const choice = slot.choices.find((c) => c.id === value);
  if (choice) Object.assign(side, choice.writes);
  else if (APP_ACTION_ID.test(value) && !isCoreControllerAction(value) && value !== STEP_CHOICE) side[slot.appInput!] = value;
  else throw new Error(`${JSON.stringify(value)} is not a choice of ${slot.hand} ${slot.label}`);
  return out;
}

/**
 * The problems of a schema's bindings, each naming its path (`bindings.left.button-a`): those
 * `parseControllerMapping` finds, plus a binding of the right controller's system button.
 */
export function schemaBindingsErrors(bindings: unknown): string[] {
  try {
    parseControllerMapping({ version: 1, name: '', bindings });
  } catch (e) {
    return [(e as Error).message.replace(/^Invalid controller mapping at /, '')];
  }
  const right = (bindings as SchemaBindings).right;
  if (right && Object.prototype.hasOwnProperty.call(right, 'menu')) return ['bindings.right.menu: the system button is reserved'];
  return [];
}

/** A label's problem, or null: 1 to 40 characters, no control characters, no leading or trailing space. */
export function controllerLabelError(value: unknown): string | null {
  if (typeof value !== 'string' || !value.trim()) return 'expected a name';
  if (value !== value.trim()) return 'remove the leading or trailing spaces';
  if ([...value].length > CONTROLLER_LABEL_MAX) return `at most ${CONTROLLER_LABEL_MAX} characters`;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\u2028\u2029]/.test(value)) return 'no control characters';
  return null;
}

/** The problems of an app's `controllerActions`, each naming its field (`controllerActions[2].kind`). */
export function appActionsErrors(value: unknown): { path: string; message: string }[] {
  const errors: { path: string; message: string }[] = [];
  if (!Array.isArray(value)) return [{ path: 'controllerActions', message: 'expected a list of actions' }];
  if (value.length > APP_ACTIONS_MAX) errors.push({ path: 'controllerActions', message: `at most ${APP_ACTIONS_MAX} actions` });
  const seen = new Set<string>();
  value.forEach((entry, i) => {
    const at = `controllerActions[${i}]`;
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) { errors.push({ path: at, message: 'expected an object with id, label and kind' }); return; }
    const { id, label, kind } = entry as Record<string, unknown>;
    if (typeof id !== 'string' || !APP_ACTION_ID.test(id)) errors.push({ path: `${at}.id`, message: 'expected a letter, then letters, digits, ".", "-", "_" or ":" (at most 64)' });
    else if (isCoreControllerAction(id) || id === STEP_CHOICE) errors.push({ path: `${at}.id`, message: `${id} is a built-in action` });
    else if (seen.has(id)) errors.push({ path: `${at}.id`, message: `${id} is declared twice` });
    else seen.add(id);
    const labelError = controllerLabelError(label);
    if (labelError) errors.push({ path: `${at}.label`, message: labelError });
    if (kind !== 'button' && kind !== 'axis') errors.push({ path: `${at}.kind`, message: 'expected button or axis' });
  });
  return errors;
}

/** The runtime mapping of a schema. */
export function toControllerMapping(schema: Pick<ControllerSchema, 'name' | 'bindings'>): ControllerMapping {
  return parseControllerMapping({ version: 1, name: schema.name, bindings: schema.bindings });
}

/** What a build stamps next to the mapping: which schema it came from, for later per-device overrides. */
export interface BakedControllerSchema {
  id: string;
  name: string;
  revision: string;
}

/** Reads a stamped `__APP_CONTROLLER_SCHEMA__`; null when absent or malformed. */
export function bakedControllerSchema(value: unknown): BakedControllerSchema | null {
  if (!value || typeof value !== 'object') return null;
  const { id, name, revision } = value as Record<string, unknown>;
  return typeof id === 'string' && typeof name === 'string' && typeof revision === 'string' ? { id, name, revision } : null;
}
