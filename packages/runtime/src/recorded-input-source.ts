// Consumer-side replay state helpers. No renderer/global-clock patch, DOM dispatch or hardware access.
import { RecordedInputCodecs, recordedInputAssert as check, recordedInputCopy, type RecordedKeyboard, type RecordedMouse, type RecordedInputGap, type RecordedModifiers } from './recorded-input.ts';

export class RecordedInputClock {
  private at = 0; private anchor = 0; private base = 0; private origin = 0; private frontier = 0; private out = 0; private running = false; private lastWall = -Infinity; private retired = false;
  readonly now: () => number;
  constructor(now = () => performance.now()) { this.now = now; }
  wall() { if (this.retired) return Number.isFinite(this.lastWall) ? this.lastWall : 0; const n = this.now(); check(Number.isFinite(n) && n >= this.lastWall, 'clock-invalid'); this.lastWall = n; return n; }
  reset(position: number, out: number, first: number | null) { check(Number.isFinite(position) && position >= 0 && Number.isFinite(out) && out >= position && (first === null || Number.isFinite(first) && first >= position && first < out), 'invalid-range'); this.retired = false; this.anchor = this.base = this.wall(); this.origin = this.at = position; this.out = out; this.frontier = first ?? out; this.running = false; }
  position() { const wall = this.wall(); if (this.running) this.at = Math.min(this.out, this.frontier, this.at + wall - this.anchor); this.anchor = wall; return this.at; }
  mapped(offset = this.position()) { return this.base + offset - this.origin; }
  hold() { this.position(); this.running = false; }
  run() { this.anchor = this.wall(); this.running = true; }
  next(offset: number | null) { const at = this.position(); check(offset === null || Number.isFinite(offset) && offset >= at && offset < this.out, 'clock-invalid'); this.frontier = offset ?? this.out; this.anchor = this.wall(); }
  get due() { return this.frontier; }
  retire() { this.running = false; this.retired = true; }
}
const neutral = (): RecordedModifiers => ({ shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false });
const modifierKey: Record<string, keyof RecordedModifiers> = { ShiftLeft: 'shift', ShiftRight: 'shift', ControlLeft: 'ctrl', ControlRight: 'ctrl', AltLeft: 'alt', AltRight: 'alt', MetaLeft: 'meta', MetaRight: 'meta', CapsLock: 'capsLock', NumLock: 'numLock' };
export interface RecordedDigitalCheckpoint { known: boolean; keys: string[]; buttons: number; captures: number[]; modifiers: RecordedModifiers; focused: boolean; lastCommitted?: number; compositionId?: number | null }
export type RecordedDigitalEffect =
  | { type: 'cancel'; reason: string }
  | { type: 'key'; input: RecordedKeyboard; allowDefault: boolean; modifiers: RecordedModifiers }
  | { type: 'pointer'; input: RecordedMouse; modifiers: RecordedModifiers }
  | { type: 'text'; input: Extract<RecordedKeyboard, { type: 'text' }> };
/** State-only neutralization. The real sink must ACK cancellation; these effects are NOT DOM/CEF success. */
export class RecordedDigitalState {
  private codecs = new RecordedInputCodecs(); private known = true; private focused = true;
  private held = new Set<string>(); private blocked = new Set<string>(); private buttons = 0; private blockedButtons = 0; private captures = new Set<number>();
  private mods = neutral(); private blockedMods = new Set<keyof RecordedModifiers>(); private keyBlockedMods = new Set<keyof RecordedModifiers>();
  private lastCommitted = 0; private composition: number | null = null; private blockedTransactions = new Set<number>(); private routes = new Map<number, string>();
  snapshot() { return recordedInputCopy({ known: this.known, focused: this.focused, heldKeys: [...this.held].sort(), buttons: this.buttons, blockedButtons: this.blockedButtons, captures: [...this.captures].sort((a,b) => a-b), modifiers: this.mods, lastCommitted: this.lastCommitted }); }
  restore(value: RecordedDigitalCheckpoint) {
    const s = recordedInputCopy(value, 65536), fields = ['known','keys','buttons','captures','modifiers','focused','lastCommitted','compositionId'];
    check(s && Object.keys(s).every(k => fields.includes(k)) && typeof s.known === 'boolean' && typeof s.focused === 'boolean' && Array.isArray(s.keys) && s.keys.length <= 256 && s.keys.every(k => typeof k === 'string' && k.length > 0 && k.length <= 160) && new Set(s.keys).size === s.keys.length && Number.isInteger(s.buttons) && s.buttons >= 0 && s.buttons <= 31 && Array.isArray(s.captures) && s.captures.length <= 32 && s.captures.every(Number.isSafeInteger) && s.captures.every(n => n >= 0) && new Set(s.captures).size === s.captures.length && s.modifiers && Object.keys(neutral()).length === Object.keys(s.modifiers).length && Object.keys(neutral()).every(k => typeof s.modifiers[k as keyof RecordedModifiers] === 'boolean') && (s.lastCommitted === undefined || Number.isSafeInteger(s.lastCommitted) && s.lastCommitted >= 0) && (s.compositionId === undefined || s.compositionId === null || Number.isSafeInteger(s.compositionId) && s.compositionId > 0), 'invalid-checkpoint');
    this.held.clear(); this.buttons = 0; this.captures.clear(); this.mods = neutral(); this.blocked = new Set(s.keys); this.blockedButtons = s.buttons;
    this.blockedMods = new Set((Object.keys(s.modifiers) as (keyof RecordedModifiers)[]).filter(k => s.modifiers[k]));
    this.keyBlockedMods.clear();
    for (const k of s.keys) if (modifierKey[k]) this.keyBlockedMods.add(modifierKey[k]);
    this.known = s.known; this.focused = s.focused; this.lastCommitted = s.lastCommitted ?? 0; this.routes.clear(); this.blockedTransactions.clear(); this.composition = null;
    if (s.compositionId) this.blockedTransactions.add(s.compositionId);
  }
  neutralize(reason: string): RecordedDigitalEffect[] {
    for (const k of this.held) { this.blocked.add(k); if (modifierKey[k]) this.keyBlockedMods.add(modifierKey[k]); }
    this.blockedButtons |= this.buttons;
    for (const k of Object.keys(this.mods) as (keyof RecordedModifiers)[]) if (this.mods[k]) this.blockedMods.add(k);
    if (this.composition !== null) this.blockedTransactions.add(this.composition);
    this.held.clear(); this.buttons = 0; this.captures.clear(); this.mods = neutral(); this.composition = null;
    check(this.blocked.size <= 256 && this.blockedTransactions.size <= 256, 'input-bound');
    return [{ type: 'cancel', reason }];
  }
  capture(pointerId: number) { check(this.known && this.focused && this.buttons !== 0 && Number.isSafeInteger(pointerId) && pointerId >= 0 && this.captures.size < 32, 'capture-unavailable'); this.captures.add(pointerId); }
  private observeModifiers(m: RecordedModifiers, silent: boolean, keyboard = false) {
    for (const k of Object.keys(m) as (keyof RecordedModifiers)[]) {
      if (silent && m[k]) { this.blockedMods.add(k); if (keyboard) this.keyBlockedMods.add(k); }
      else if (!m[k]) { this.blockedMods.delete(k); if (keyboard) this.keyBlockedMods.delete(k); }
    }
  }
  private mask(m: RecordedModifiers) { return Object.fromEntries((Object.keys(m) as (keyof RecordedModifiers)[]).map(k => [k, m[k] && !this.blockedMods.has(k) && !this.keyBlockedMods.has(k)])) as unknown as RecordedModifiers; }
  apply(value: RecordedKeyboard | RecordedMouse | RecordedInputGap, silent = false): RecordedDigitalEffect[] {
    const d = recordedInputCopy(value, 65536);
    if (d.type === 'gap') {
      check(Object.keys(d).length === 3 && Number.isSafeInteger(d.throughSequence) && d.throughSequence > 0 && typeof d.reason === 'string' && d.reason.length > 0 && d.reason.length <= 160, 'invalid-input');
      this.known = false; const effects = this.neutralize('gap'); return silent ? [] : effects;
    }
    const kind = d.type === 'pointer' ? 'mouse' : 'keyboard';
    check(this.codecs.get(kind, kind === 'mouse' ? 'app-mouse-v1' : 'app-keyboard-v1')!.validate(d), 'invalid-input');
    if (d.type === 'boundary') {
      if (d.action === 'focus') { this.focused = true; return []; }
      if (d.action === 'gap') this.known = false;
      if (d.action === 'blur') this.focused = false;
      const effects = this.neutralize(d.action); return silent ? [] : effects;
    }
    if (d.type === 'pointer') {
      if (d.action === 'blur' || d.action === 'cancel' || d.action === 'lost-capture') { if (d.action === 'blur') this.focused = false; const effects = this.neutralize(d.action); return silent ? [] : effects; }
      if (d.action === 'focus') { this.focused = true; return []; }
      const bit = d.button >= 0 ? [1,4,2,8,16][d.button] : 0;
      if (silent) { this.blockedButtons = d.buttons; this.observeModifiers(d.modifiers, true); return []; }
      if (!this.known || !this.focused) return [];
      // A neutral or partial held-button snapshot re-arms blocked buttons it no longer holds.
      if (d.action !== 'down') this.blockedButtons &= d.buttons | this.buttons;
      // A mouse-only track supplies its own neutral/fresh modifier evidence; no keyboard up is required.
      this.observeModifiers(d.modifiers, false);
      if (d.action === 'down') { if (this.blockedButtons & bit || this.buttons & bit) return []; this.buttons |= bit; }
      if (d.action === 'up') { this.blockedButtons &= ~bit; if (!(this.buttons & bit)) return []; this.buttons &= ~bit; if (!this.buttons) this.captures.clear(); }
      // A move's held-button snapshot cannot manufacture a missing down.
      this.blockedButtons |= d.buttons & ~this.buttons;
      const input = { ...d, buttons: this.buttons };
      this.mods = this.mask(d.modifiers);
      return [{ type: 'pointer', input, modifiers: this.mods }];
    }
    if (d.type === 'key') {
      if (d.transactionId !== null) {
        const route = this.routes.get(d.transactionId); check(!route || route === d.route, 'transaction-conflict'); this.routes.set(d.transactionId, d.route); this.trim();
      }
      const modifier = modifierKey[d.code];
      if (d.action === 'up') { this.blocked.delete(d.code); if (modifier && !d.modifiers[modifier]) { this.blockedMods.delete(modifier); this.keyBlockedMods.delete(modifier); } }
      if (silent) { if (d.action === 'down') this.blocked.add(d.code); else this.blocked.delete(d.code); this.observeModifiers(d.modifiers, true, true); if (d.transactionId !== null) this.blockedTransactions.add(d.transactionId); this.trim(); return []; }
      if (!this.known || !this.focused || this.blocked.has(d.code) || d.action === 'down' && (d.repeat && !this.held.has(d.code) || !d.repeat && this.held.has(d.code))) {
        if (d.transactionId !== null) this.blockedTransactions.add(d.transactionId); this.trim(); return [];
      }
      if (d.action === 'up') { if (!this.held.delete(d.code)) return []; }
      else { check(this.held.size < 256, 'input-bound'); this.held.add(d.code); }
      this.mods = this.mask(d.modifiers); this.trim();
      return [{ type: 'key', input: d, allowDefault: d.route === 'key', modifiers: this.mods }];
    }
    const route = this.routes.get(d.transactionId); check(!route || route === d.route, 'transaction-conflict'); this.routes.set(d.transactionId, d.route); this.trim();
    if (silent) {
      // A transaction begun before the seek position cannot commit its historical edit after reconstruction.
      if (d.phase === 'commit' || d.phase === 'cancel') { this.lastCommitted = Math.max(this.lastCommitted, d.transactionId); if (this.composition === d.transactionId) this.composition = null; }
      else { this.composition = d.transactionId; this.blockedTransactions.add(d.transactionId); }
      this.trim(); return [];
    }
    if (!this.known || !this.focused || d.transactionId <= this.lastCommitted || this.blockedTransactions.has(d.transactionId)) return [];
    if (d.phase === 'start') this.composition = d.transactionId;
    if (d.phase === 'commit' || d.phase === 'cancel') { this.lastCommitted = d.transactionId; this.composition = null; }
    this.trim();
    return d.route === 'text' ? [{ type: 'text', input: d }] : [];
  }
  private trim() {
    for (const id of this.routes.keys()) if (id < this.lastCommitted) this.routes.delete(id);
    for (const id of this.blockedTransactions) if (id < this.lastCommitted) this.blockedTransactions.delete(id);
    check(this.routes.size <= 256 && this.blockedTransactions.size <= 256 && this.blocked.size <= 256, 'input-bound');
  }
}
