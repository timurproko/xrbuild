/** What an app declares to Voice Assistant, and what flows through it. Data and types only: no DOM, device or model. */

export type ControlKind = 'button' | 'toggle' | 'choice' | 'slider' | 'text' | 'dialog';

export interface ControlOption { value: string; label: string; /** Other names people say for it, in any language. */ aliases?: readonly string[] }

/** The range of a numeric control in the units a person says (70 percent is 70 of 0 to 100 %). */
export interface ControlRange { min: number; max: number; step?: number; unit?: string; /** How far "up" or "down" moves when no amount is said; without it an amount is a share of the range. */ nudge?: number }

/** What a control reports about itself each time a sentence is understood. */
export interface ControlState {
  /** The current value: a number, an on/off, an option value or text. Buttons have none. */
  value?: number | boolean | string;
  enabled: boolean;
  visible: boolean;
  /** A pointer or ray is on it now. */
  hover?: boolean;
  /** It has the keyboard or controller focus. */
  focus?: boolean;
  /** Why it is turned off, in a few words ("Choose a gift first"): voice says it when it is asked to use the control. */
  why?: string;
}

/**
 * One thing the app asks to be understood by voice. `perform` takes the same path as a click, a drag or a keystroke on the
 * control: the adapter calls the handler the app gave the control, never a second state.
 */
export interface VoiceControl {
  /** Stable and unique in the app, lower-case words joined by `-`. */
  id: string;
  kind: ControlKind;
  /** The name written on screen, which is also what the model reads. */
  label: string;
  /** Other names people say, in any language. Each also matches as the start of a word, so "wrap" covers "wrapped" and "wrapping". */
  aliases?: readonly string[];
  options?: readonly ControlOption[];
  range?: ControlRange;
  /** A text control that must be filled before the app moves on. */
  required?: boolean;
  /** A button that moves the app on: it is refused while a required text control is empty. */
  submit?: boolean;
  /**
   * The window this control belongs to. While a control of a window is on screen (a dialog: while it is open), only that
   * window's controls take voice: nothing behind it reacts, and the words for cancel, close and no press its `dismiss` control.
   */
  window?: string;
  /** The control that closes its window without doing anything, such as Cancel. */
  dismiss?: boolean;
  /**
   * It does what cannot be taken back, such as placing an order. Voice uses it only when the person says its own name or one of
   * its aliases, never on the commands model's guess, and never in a sentence that says no.
   */
  guarded?: boolean;
  /** Its place in a numbered row, as a step of a step bar: "step 3" and "the third step" press it. */
  step?: number;
  read(): ControlState;
  perform(action: ControlAction): void;
  /** Shows that voice just changed this control (on) and takes it away again (off). Drawn with the kit control's own parts. */
  highlight?(on: boolean): void;
  /** Shows (with a message) or takes away (null) the note that this control is missing. */
  invalid?(message: string | null): void;
}

/** What `perform` is asked to do. Each applies to the kinds named in `ACTIONS_BY_KIND`. */
export type ControlAction =
  | { type: 'activate' }
  | { type: 'set'; value: number }
  | { type: 'choose'; option: string }
  | { type: 'toggle'; on: boolean }
  | { type: 'fill'; text: string }
  | { type: 'open' }
  | { type: 'close' };

export interface CustomActionParameter { type: 'string' | 'number'; description: string; enum?: readonly string[] }

/** An app-level action no single control owns, such as Reset or Go to the next step. */
export interface VoiceAction {
  /** A lower-case word with `_`: it becomes a function the model can call. */
  id: string;
  /** What it does, in one plain sentence: the model reads it. */
  description: string;
  parameters?: Record<string, CustomActionParameter>;
  /** Names people say for it. An action without parameters that has names is also understood without the model. */
  aliases?: readonly string[];
  perform(args: Record<string, string | number>): void;
  /** Puts things back. An action without it is refused by Undo and says so. */
  undo?(args: Record<string, string | number>): void;
  /** It cannot be taken back, such as starting over: voice runs it only on its own names, never on the commands model's guess. */
  guarded?: boolean;
}

/** The screen as data: `buildTools` turns it into the functions the model reads, and `contextText` into the lines the developer view shows. */
export interface VoiceContext {
  scene: string;
  controls: Array<{
    id: string; kind: ControlKind; label: string; value?: number | boolean | string; enabled: boolean;
    options?: string[]; range?: ControlRange; required?: boolean;
  }>;
  hover?: string;
  focus?: string;
  /** The control that takes spoken words as text, when one is focused. */
  dictation?: string;
  /** The control the last command changed, so "it" and "a bit more" have a meaning. */
  recent?: string;
  actions: Array<{ id: string; description: string }>;
}

/** A call the model made, before any check. */
export interface RawCall { name: string; args: Record<string, string | number | boolean> }

/** A call that passed the check, with the control and values resolved. */
export type CheckedAction =
  | { kind: 'control'; control: VoiceControl; action: ControlAction; call: RawCall }
  | { kind: 'custom'; action: VoiceAction; args: Record<string, string | number>; call: RawCall }
  | { kind: 'undo'; call: RawCall };

export interface Refusal { call: RawCall; reason: string; code: RefusalCode; /** The required controls that are empty. */ missing?: string[] }
export type RefusalCode = 'unknown-function' | 'unknown-control' | 'not-visible' | 'disabled' | 'wrong-kind' | 'bad-value' | 'out-of-range' | 'missing-argument' | 'unknown-option' | 'missing-required' | 'behind-window' | 'guarded';

/**
 * Several controls fit what was said, so the person chooses; or, with `fills` `option`, the control is clear and its value is
 * not, so the person chooses among its options.
 */
export interface Ambiguity { call: RawCall; question: string; candidates: Array<{ id: string; label: string; aliases?: readonly string[] }>; fills?: 'control' | 'option' }

export interface CheckResult { actions: CheckedAction[]; refused: Refusal[]; ambiguous: Ambiguity[] }

/** One step of the run, in the order the developer view and the logs show it. */
export type VoiceEvent =
  | { type: 'heard'; text: string; source: 'typed' | 'replay' | 'speech' }
  | { type: 'context'; context: VoiceContext; text: string }
  | { type: 'model'; output: string; ms: number }
  | { type: 'matched'; calls: RawCall[] }
  | { type: 'calls'; calls: RawCall[] }
  | { type: 'checked'; result: CheckResult }
  | { type: 'ran'; descriptions: string[]; controls: string[] }
  | { type: 'clarify'; question: string; candidates: Array<{ id: string; label: string }> }
  | { type: 'proposal'; descriptions: string[] }
  | { type: 'declined'; reason: string }
  | { type: 'undone'; description: string }
  | { type: 'error'; message: string }
  | { type: 'dictating'; control: string | undefined };

/** The spoken languages the first release understands, by the codes TinyASR and TinyLID use. */
export type SpeechLanguage = 'en' | 'ru' | 'uk' | 'pl' | 'de';
export const SPEECH_LANGUAGES: readonly SpeechLanguage[] = ['en', 'ru', 'uk', 'pl', 'de'];
export const SPEECH_LANGUAGE_NAMES: Record<SpeechLanguage, string> = { en: 'English', ru: 'Russian', uk: 'Ukrainian', pl: 'Polish', de: 'German' };

export interface VoiceSettings {
  /** Master switch: off means nothing listens and the microphone is never opened. */
  voice: boolean;
  /** `default` for the system's microphone, or `device:<name>` for the one chosen in the panel. The name stays on this device. */
  microphone: string;
  /** Continuous keeps the microphone open and ends a turn at a pause; Push to talk listens only while a button is held. */
  listening: 'continuous' | 'push';
  /** What the caption shows while someone speaks: each word as it comes, the finished sentence only, or nothing. */
  captions: 'live' | 'final' | 'off';
  /** Whether the control a command changed is highlighted for a moment. */
  feedback: boolean;
  /** The languages that may be recognised. Read once at the start: they pick the speech packs. */
  languages: SpeechLanguage[];
  /** One fixed language, or `auto` to detect among `languages`. */
  spoken: 'auto' | SpeechLanguage;
  /** Light is TinyASR's low-processor mode, Best searches four candidates (about 20% slower). */
  accuracy: 'light' | 'standard' | 'best';
  /** What to do when two controls fit: ask which one, show what it would do, or do nothing. */
  unsure: 'ask' | 'show' | 'nothing';
  /** Whether one sentence may run several actions. */
  multi: boolean;
  /** Where the commands model runs. Read once at the start. */
  device: 'gpu' | 'cpu' | 'either';
  /** When the model files are loaded. Read once at the start. */
  load: 'start' | 'first-use';
  developer: boolean;
  keepText: boolean;
}

export const DEFAULT_SETTINGS: VoiceSettings = Object.freeze({
  voice: true, microphone: 'default', listening: 'continuous', captions: 'live', feedback: true, languages: [...SPEECH_LANGUAGES], spoken: 'auto', accuracy: 'standard',
  unsure: 'ask', multi: true, device: 'gpu', load: 'start', developer: false, keepText: false,
});

/** The commands model: a sentence and its context in, the text the model wrote out. */
export interface CommandsModel {
  infer(request: { text: string; context: VoiceContext; tools: ToolDeclaration[] }): Promise<{ output: string; ms: number }>;
  dispose?(): void;
}

export interface ToolDeclaration {
  type: 'function';
  function: { name: string; description: string; parameters: { type: 'object'; properties: Record<string, { type: string; description: string; enum?: string[] }>; required: string[] } };
}
