// Pure managed-keyboard replay model. No DOM, CEF, OS keyboard, clipboard or clock access; effects are not delivery evidence.
import { RecordedInputCodecs, recordedInputAssert as check, recordedInputCopy, type RecordedInputStateRecord, type RecordedKeyboard, type RecordedModifiers } from './recorded-input.ts';
import { RecordedDigitalState, type RecordedDigitalCheckpoint } from './recorded-input-source.ts';
import { recordedMouseModifiers } from './recorded-mouse-source.ts';

/** The only route this slice implements: physical keys and committed text into the leased Desktop app document. */
export const RECORDED_KEYBOARD_ROUTE = Object.freeze({ kind: 'keyboard', schema: 'app-keyboard-v1', mode: 'default' } as const);
/** Bounded reconstruction allowance (records and wall milliseconds), held-key bound and the largest single CHAR. */
export const RECORDED_KEYBOARD_LIMITS = Object.freeze({ reconstructionRecords: 65536, reconstructionMs: 5000, heldKeys: 256, charUnits: 32 });
const range = (prefix: string, items: Iterable<string | number>) => [...items].map(i => `${prefix}${i}`);
/**
 * US physical `code` values the native sink maps to a Windows scan code and virtual key. The recorder normalizer keeps
 * the same list (embedded code cannot import this module); a test pins them equal and the real CEF fixture plays each.
 */
export const RECORDED_KEYBOARD_CODES: readonly string[] = Object.freeze([
  ...range('Key', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'), ...range('Digit', '0123456789'), ...range('F', Array.from({ length: 24 }, (_, i) => i + 1)),
  'Minus', 'Equal', 'BracketLeft', 'BracketRight', 'Backslash', 'Semicolon', 'Quote', 'Backquote', 'Comma', 'Period', 'Slash', 'IntlBackslash',
  'Backspace', 'Tab', 'Enter', 'Escape', 'Space', 'Insert', 'Delete', 'Home', 'End', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock', 'ContextMenu',
  ...range('Numpad', '0123456789'), 'NumpadAdd', 'NumpadSubtract', 'NumpadMultiply', 'NumpadDivide', 'NumpadDecimal', 'NumpadEnter',
]);
const CODES = new Set(RECORDED_KEYBOARD_CODES);
const neutral = (): RecordedModifiers => ({ shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false });
type CheckpointState = Extract<RecordedInputStateRecord, { action: 'checkpoint' }>['state'];
type TextRecord = Extract<RecordedKeyboard, { type: 'text' }>;
type KeyRecord = Extract<RecordedKeyboard, { type: 'key' }>;

/**
 * Translate a recorded keyboard checkpoint (bridge convention: held `key:<code>`, modifier bits as for mouse, focus
 * true/false/null, capture null, provisional composition text or null) to digital state. Unknown focus stays
 * unknown; a foreign label or a capture refuses instead of being reinterpreted. Held keys are blocked history.
 */
export function recordedKeyboardCheckpoint(value: CheckpointState): RecordedDigitalCheckpoint & { composition: boolean } {
  const s = recordedInputCopy(value, 65536) as CheckpointState;
  check(s && typeof s === 'object' && typeof s.known === 'boolean', 'invalid-checkpoint');
  const unknown = { known: false, keys: [], buttons: 0, captures: [], modifiers: neutral(), focused: true, composition: false };
  if (!s.known) { check(Object.keys(s).length === 1, 'invalid-checkpoint'); return unknown; }
  check(Array.isArray(s.held) && s.held.length <= RECORDED_KEYBOARD_LIMITS.heldKeys && new Set(s.held).size === s.held.length
    && s.held.every(h => typeof h === 'string' && h.startsWith('key:') && CODES.has(h.slice(4))), 'unrepresentable-checkpoint');
  check(s.capture === null && (s.composition === null || typeof s.composition === 'string') && (s.focus === null || typeof s.focus === 'boolean'), 'unrepresentable-checkpoint');
  if (s.focus === null) return unknown;
  return { known: true, keys: s.held!.map(h => h.slice(4)), buttons: 0, captures: [], modifiers: recordedMouseModifiers(s.modifiers!), focused: s.focus!, composition: s.composition !== null };
}

/** The one delivery route of a text record. Everything else is evidence-only: acknowledged, never sent natively. */
export type RecordedKeyboardTextRoute = 'char' | 'paragraph' | 'ime-set' | 'ime-commit' | 'ime-cancel' | 'commit-text' | 'evidence';
export function recordedKeyboardTextRoute(d: TextRecord): RecordedKeyboardTextRoute {
  if (d.compositionId !== null) {
    if (d.phase === 'update' && d.inputType === 'compositionupdate') return 'ime-set';
    if (d.phase === 'commit' && d.inputType === 'compositionend') return 'ime-commit';
    return d.phase === 'cancel' ? 'ime-cancel' : 'evidence';
  }
  if (d.route === 'key') {
    // Deletion, history and formatting come from the replayed keydown's own native default.
    if (d.phase !== 'start') return 'evidence';
    return d.inputType === 'insertText' ? 'char' : d.inputType === 'insertParagraph' || d.inputType === 'insertLineBreak' ? 'paragraph' : 'evidence';
  }
  // A committed edit without a key (e.g. an emoji panel): its text is delivered once, at its first record.
  return d.inputType === 'insertText' && (d.phase === 'start' || d.phase === 'commit') ? 'commit-text' : 'evidence';
}
const loneSurrogate = (text: string) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(text);
/** CHAR text: 1..32 UTF-16 units, no control characters, no lone surrogate. */
export function recordedKeyboardCharText(text: string): boolean {
  return text.length > 0 && text.length <= RECORDED_KEYBOARD_LIMITS.charUnits && !/[\u0000-\u001f\u007f-\u009f]/.test(text) && !loneSurrogate(text);
}
/**
 * The keypress a delivered keydown produces by itself when no text transaction was recorded for it (Enter on a button,
 * implicit form submit, Space scrolling): '\r' for Enter, else the key's single printable code point. Ctrl alone, Alt
 * alone and Meta produce none; Ctrl+Alt is AltGr typing. Kept equal to the native `Policy::keyChar`.
 */
export function recordedKeyboardKeyChar(code: string, key: string, m: RecordedModifiers): string {
  if (m.ctrl !== m.alt || m.meta) return '';
  if (code === 'Enter' || code === 'NumpadEnter') return '\r';
  const points = [...key];
  return points.length === 1 && !/[\u0000-\u001f\u007f-\u009f]/.test(key) && !loneSurrogate(key) ? key : '';
}
const clipboard = (d: KeyRecord) => {
  const m = d.modifiers;
  // Ctrl+Alt is AltGr (ordinary typing), never a clipboard shortcut.
  return (m.ctrl && !m.alt || m.meta) && ['KeyC', 'KeyV', 'KeyX'].includes(d.code) || d.code === 'Insert' && (m.shift || m.ctrl) || d.code === 'Delete' && m.shift;
};
/** Whole-clip preflight for one record; refusals happen before any gate. Replay never touches the OS clipboard. */
export function recordedKeyboardRefusal(d: RecordedKeyboard): string | null {
  if (d.type === 'boundary') return null;
  if (d.type === 'key') {
    if (d.modifiers.numLock) return 'unrepresentable-modifiers';
    if (!CODES.has(d.code)) return 'unsupported-key-code';
    if (d.action === 'down' && clipboard(d)) return 'clipboard-shortcut';
    return null;
  }
  if (d.compositionId === null && d.route === 'text' && d.inputType !== 'insertText') return 'unsupported-text-edit';
  // Lone surrogates refuse in every text record, evidence-only included (the normalizer's rule).
  if (loneSurrogate(d.text)) return 'unrepresentable-text';
  const route = recordedKeyboardTextRoute(d);
  if (route === 'char' && !recordedKeyboardCharText(d.text)) return 'unrepresentable-text';
  if (['commit-text', 'ime-commit'].includes(route) && (d.text.length === 0 || loneSurrogate(d.text))) return 'unrepresentable-text';
  if (route === 'ime-set' && loneSurrogate(d.text)) return 'unrepresentable-text';
  return null;
}

export type RecordedKeyboardEffect =
  | { type: 'cancel'; reason: string }
  | { type: 'key'; input: KeyRecord; modifiers: RecordedModifiers; allowDefault: boolean }
  /** One KEYEVENT_CHAR per UTF-16 unit. `suppressed`: the delivered keydown was prevented, so the browser drops it. */
  | { type: 'char'; text: string; modifiers: RecordedModifiers; transactionId: number; suppressed: boolean }
  | { type: 'ime'; action: 'set' | 'commit' | 'cancel'; text: string; transactionId: number };

/**
 * Digital keyboard state for one leased Desktop keyboard, wrapping the published digital helper (held keys, blocked
 * keys, modifier masking, route conflicts). Adds exactly-one-route text delivery: a transaction delivers only when its
 * start was delivered in the current timeline generation, and its text is sent once. Silent history, neutralization
 * and restore block every open transaction; nothing historical is ever typed.
 */
export class RecordedKeyboardState {
  private digital = new RecordedDigitalState(); private codecs = new RecordedInputCodecs();
  private current = 0; private started = false; private textDone = false; private composing = false;
  private keydown = false; private prevented = false; private mods = neutral();
  /** The delivered keydown's own keypress, sent before the next key record unless a text record claims the keydown. */
  private fallback: { text: string; modifiers: RecordedModifiers; transactionId: number } | null = null;
  /** The restored checkpoint had an open composition: it is history, so no transaction may open until a fresh start. */
  private historicalComposition = false;
  snapshot() { return { ...this.digital.snapshot(), transaction: this.current, started: this.started, composing: this.composing }; }
  /** Storage checkpoint (bridge convention) as blocked history. */
  restore(state: CheckpointState) {
    const { composition, ...cp } = recordedKeyboardCheckpoint(state); this.restoreDigital(cp); this.historicalComposition = composition;
  }
  /** Already-translated digital checkpoint (shared conformance traces). */
  restoreDigital(cp: RecordedDigitalCheckpoint) { this.digital.restore(cp); this.current = 0; this.reset(); this.historicalComposition = false; }
  neutralize(reason: string) { const effects = this.digital.neutralize(reason); this.reset(); return effects as RecordedKeyboardEffect[]; }
  /** The guard reported the last delivered keydown as default-prevented: its CHAR is suppressed, as the browser would. */
  keyPrevented() { if (this.keydown) this.prevented = true; }
  /** Ordered state record (checkpoint/focus/cancel/clock-segment); never an action. */
  state(record: RecordedInputStateRecord, silent = false): RecordedKeyboardEffect[] {
    // A known live state is authoritative; a checkpoint only installs history (silent) or replaces unknown state.
    if (record.action === 'checkpoint') { if (silent || !this.digital.snapshot().known) this.restore(record.state); return []; }
    if (record.action === 'focus') return this.apply({ type: 'boundary', action: record.focused ? 'focus' : 'blur' }, silent);
    if (record.action === 'cancel') { const effects = this.neutralize(record.reason); return silent ? [] : effects; }
    return [];
  }
  gap(throughSequence: number, reason: string, silent = false) { const effects = this.digital.apply({ type: 'gap', throughSequence, reason }, silent); this.reset(); return effects as RecordedKeyboardEffect[]; }
  apply(value: RecordedKeyboard, silent = false): RecordedKeyboardEffect[] {
    const d = recordedInputCopy(value, 65536);
    check(this.codecs.get('keyboard', 'app-keyboard-v1')!.validate(d), 'invalid-input');
    if (d.type === 'boundary') { const effects = this.digital.apply(d, silent); if (d.action !== 'focus') this.reset(); return effects as RecordedKeyboardEffect[]; }
    if (d.type === 'key') {
      const out: RecordedKeyboardEffect[] = [];
      // The previous keydown had no text record: its own keypress precedes this key record, as live CHAR would.
      if (this.fallback && !silent) out.push({ type: 'char', ...this.fallback, suppressed: this.prevented });
      this.fallback = null;
      const effects = this.digital.apply(d, silent);
      if (d.action === 'down') { this.keydown = effects.length > 0; this.prevented = false; }
      if (d.transactionId !== null) this.open(d.transactionId, d.action === 'down' && effects.length > 0);
      for (const e of effects) if (e.type === 'key') {
        this.mods = e.modifiers; out.push({ type: 'key', input: e.input as KeyRecord, modifiers: e.modifiers, allowDefault: e.allowDefault });
        if (d.action === 'down') { const text = recordedKeyboardKeyChar(d.code, d.key, e.modifiers); if (text) this.fallback = { text, modifiers: e.modifiers, transactionId: d.transactionId ?? 0 }; }
      }
      return out;
    }
    this.fallback = null; // any text record after the keydown is authoritative: the text route decides its CHAR
    const before = this.digital.snapshot();
    this.digital.apply(d, silent); // route-conflict and commit bookkeeping; its text effects are superseded by the table below
    const closesComposition = d.compositionId !== null && (d.phase === 'commit' || d.phase === 'cancel');
    if (silent) { this.open(d.transactionId, false); if (closesComposition) this.historicalComposition = false; return []; }
    // Only a real start opens a deliverable transaction: a composition only at compositionstart, never inside a
    // composition the restored checkpoint left open (its later records are history, never committed).
    const fresh = d.phase === 'start' && (d.compositionId === null ? !this.historicalComposition : d.inputType === 'compositionstart');
    if (d.transactionId !== this.current) this.open(d.transactionId, fresh && before.known && before.focused && d.transactionId > before.lastCommitted);
    if (d.transactionId !== this.current) return []; // an older transaction's record is evidence, whatever the current state
    if (closesComposition) this.historicalComposition = false;
    if (!this.started) return [];
    const route = recordedKeyboardTextRoute(d), id = d.transactionId;
    const closing = d.phase === 'commit' || d.phase === 'cancel';
    let effect: RecordedKeyboardEffect | null = null;
    if ((route === 'char' || route === 'paragraph') && this.keydown && !this.textDone) { this.textDone = true; effect = { type: 'char', text: route === 'char' ? d.text : '\r', modifiers: this.mods, transactionId: id, suppressed: this.prevented }; }
    else if (route === 'ime-set') { this.composing = true; effect = { type: 'ime', action: 'set', text: d.text, transactionId: id }; }
    else if (route === 'ime-commit') { this.composing = false; effect = { type: 'ime', action: 'commit', text: d.text, transactionId: id }; }
    else if (route === 'ime-cancel' && this.composing) { this.composing = false; effect = { type: 'ime', action: 'cancel', text: '', transactionId: id }; }
    else if (route === 'commit-text' && !this.textDone) { this.textDone = true; effect = { type: 'ime', action: 'commit', text: d.text, transactionId: id }; }
    if (closing) this.started = false;
    return effect ? [effect] : [];
  }
  /** Transactions are strictly sequential: a new id ends the old one. Only a delivered start opens a deliverable one. */
  private open(id: number, deliverable: boolean) {
    if (id < this.current) return;
    if (id > this.current) { this.current = id; this.started = deliverable; this.textDone = false; this.composing = false; }
  }
  private reset() { this.fallback = null; this.historicalComposition = false; this.started = false; this.textDone = false; this.composing = false; this.keydown = false; this.prevented = false; this.mods = neutral(); }
}
