// Pure managed-mouse replay model. No DOM, CEF, OS pointer or clock access; effects are not delivery evidence.
import { RecordedInputCodecs, recordedInputAssert as check, recordedInputCopy, type RecordedInputStateRecord, type RecordedModifiers, type RecordedMouse } from './recorded-input.ts';
import { RecordedDigitalState, type RecordedDigitalCheckpoint, type RecordedDigitalEffect } from './recorded-input-source.ts';

/** Browser `buttons` bit for each `button` index (left, middle, right, back, forward). */
export const RECORDED_MOUSE_BUTTON_BITS = Object.freeze([1, 4, 2, 8, 16] as const);
/** Storage modifier bits 1/2/4/8/16: Shift, Control, Alt, Meta, CapsLock. NumLock is never fabricated. */
export const RECORDED_MOUSE_MODIFIER_BITS = Object.freeze({ shift: 1, ctrl: 2, alt: 4, meta: 8, capsLock: 16 } as const);
/** Bounded reconstruction allowance for one mouse track (records and wall milliseconds). */
export const RECORDED_MOUSE_LIMITS = Object.freeze({ reconstructionRecords: 65536, reconstructionMs: 5000, buttons: 5, captures: 1 });
/** The only route this slice implements: absolute pointer on the whole mono Desktop app surface. */
export const RECORDED_MOUSE_ROUTE = Object.freeze({ kind: 'mouse', schema: 'app-mouse-v1', mode: 'default' } as const);

const neutralModifiers = (): RecordedModifiers => ({ shift: false, ctrl: false, alt: false, meta: false, capsLock: false, numLock: false });
const label = (n: number) => `button:${n}`;
const BUTTON_LABELS = Object.freeze(RECORDED_MOUSE_BUTTON_BITS.map((_, i) => label(i)));

export function recordedMouseModifiers(bits: number): RecordedModifiers {
  check(Number.isSafeInteger(bits) && bits >= 0 && bits <= 31, 'invalid-modifiers');
  const b = RECORDED_MOUSE_MODIFIER_BITS;
  return { shift: (bits & b.shift) !== 0, ctrl: (bits & b.ctrl) !== 0, alt: (bits & b.alt) !== 0, meta: (bits & b.meta) !== 0, capsLock: (bits & b.capsLock) !== 0, numLock: false };
}
export function recordedMouseModifierBits(m: RecordedModifiers): number {
  check(!m.numLock, 'unrepresentable-modifiers');
  return (Object.entries(RECORDED_MOUSE_MODIFIER_BITS) as [keyof typeof RECORDED_MOUSE_MODIFIER_BITS, number][]).reduce((bits, [k, bit]) => m[k] ? bits | bit : bits, 0);
}

type CheckpointState = Extract<RecordedInputStateRecord, { action: 'checkpoint' }>['state'];
/**
 * Translate a recorded mouse checkpoint (storage convention: held `button:0..4`, integer modifiers,
 * focus, logical capture token, null composition) to digital state. Unknown focus stays unknown;
 * any foreign label, key or composition refuses instead of being reinterpreted.
 */
export function recordedMouseCheckpoint(value: CheckpointState): RecordedDigitalCheckpoint {
  const s = recordedInputCopy(value, 65536) as CheckpointState;
  check(s && typeof s === 'object' && typeof s.known === 'boolean', 'invalid-checkpoint');
  if (!s.known) { check(Object.keys(s).length === 1, 'invalid-checkpoint'); return { known: false, keys: [], buttons: 0, captures: [], modifiers: neutralModifiers(), focused: true }; }
  check(Array.isArray(s.held) && s.held.length <= RECORDED_MOUSE_LIMITS.buttons && new Set(s.held).size === s.held.length && s.held.every(h => BUTTON_LABELS.includes(h)), 'unrepresentable-checkpoint');
  check(s.composition === null && (s.capture === null || typeof s.capture === 'string') && (s.focus === null || typeof s.focus === 'boolean'), 'unrepresentable-checkpoint');
  const buttons = s.held!.reduce((bits, h) => bits | RECORDED_MOUSE_BUTTON_BITS[BUTTON_LABELS.indexOf(h)], 0);
  check(s.capture === null || buttons !== 0, 'unrepresentable-checkpoint');
  // Historical capture is blocked history; it is never restored as a physical/logical capture.
  if (s.focus === null) return { known: false, keys: [], buttons: 0, captures: [], modifiers: neutralModifiers(), focused: true };
  return { known: true, keys: [], buttons, captures: [], modifiers: recordedMouseModifiers(s.modifiers!), focused: s.focus! };
}

export interface RecordedMouseSurface {
  /** Current app-surface CSS size and device scale; never the recorded viewport. */
  width: number; height: number; scale: number;
  /** Only `mono` is a Desktop whole-surface route; stereo/eye-half surfaces refuse. */
  display: 'mono' | 'stereo';
}
export interface RecordedMousePoint { cssX: number; cssY: number; deviceX: number; deviceY: number; inside: boolean }

/** Map normalized whole-surface coordinates to the current view exactly once. No clamp, wrap or eye remap. */
export function recordedMouseMap(input: Pick<RecordedMouse, 'x' | 'y' | 'mode'>, surface: RecordedMouseSurface | null): RecordedMousePoint {
  check(surface && surface.display === 'mono', 'mapping-unavailable');
  check(input.mode === 'absolute', 'unsupported-mode');
  const { width, height, scale } = surface;
  check([width, height, scale].every(v => Number.isFinite(v) && v > 0 && v <= 100000), 'mapping-unavailable');
  check(Number.isFinite(input.x) && Number.isFinite(input.y), 'invalid-input');
  const cssX = input.x * width, cssY = input.y * height;
  const deviceX = Math.round(cssX * scale), deviceY = Math.round(cssY * scale);
  check([cssX, cssY].every(Number.isFinite) && [deviceX, deviceY].every(v => Number.isSafeInteger(v) && Math.abs(v) <= 0x7fffffff), 'mapping-overflow');
  return { cssX, cssY, deviceX, deviceY, inside: input.x >= 0 && input.x < 1 && input.y >= 0 && input.y < 1 };
}

/** True when the native sink needs the five-button DevTools route: back/forward state or a fractional wheel. */
function recordedMouseDevtoolsRoute(d: RecordedMouse): boolean {
  return (d.buttons & 24) !== 0 || d.button >= 3 || d.action === 'wheel' && (!Number.isInteger(d.wheelX) || !Number.isInteger(d.wheelY));
}
/** Whole-clip preflight for one event; refusals happen before any gate. Returns null when representable. */
export function recordedMouseRefusal(d: RecordedMouse): string | null {
  if (d.mode !== 'absolute') return 'unsupported-mode';
  if (d.action === 'wheel' && d.wheelUnit !== 'pixel') return 'unsupported-wheel-unit';
  if (d.wheelZ !== 0) return 'unsupported-wheel-z';
  if (d.action !== 'wheel' && (d.wheelX !== 0 || d.wheelY !== 0)) return 'unsupported-wheel-combination';
  if (d.modifiers.numLock) return 'unrepresentable-modifiers';
  if (d.pointerId !== 1) return 'unsupported-pointer';
  // Back/forward state and fractional wheel deltas take the DevTools route, whose modifiers have no CapsLock bit.
  if (d.modifiers.capsLock && recordedMouseDevtoolsRoute(d)) return 'unrepresentable-modifiers';
  // Delivered PointerEvents encode chord edges as move/button>=0; a movement effect cannot replay that edge.
  if (d.action === 'move' && d.button >= 0) return 'unsupported-button-transition';
  if (['down', 'up'].includes(d.action)) {
    const bit = RECORDED_MOUSE_BUTTON_BITS[d.button];
    if (d.action === 'down' && !(d.buttons & bit) || d.action === 'up' && d.buttons & bit) return 'unrepresentable-buttons';
  }
  return null;
}

export type RecordedMouseEffect = Extract<RecordedDigitalEffect, { type: 'cancel' } | { type: 'pointer' }>;
/**
 * Digital mouse state for one leased physical pointer, on the shared digital helper. Adds the
 * mouse-only rules: storage checkpoints translate explicitly and neutral evidence re-establishes an
 * unknown state. Held or unknown state is blocked history, never a restored press or capture.
 */
export class RecordedMouseState {
  private digital = new RecordedDigitalState(); private codecs = new RecordedInputCodecs();
  snapshot() { return this.digital.snapshot(); }
  restore(state: CheckpointState) { this.digital.restore(recordedMouseCheckpoint(state)); }
  neutralize(reason: string) { return this.digital.neutralize(reason) as RecordedMouseEffect[]; }
  capture(pointerId: number) { this.digital.capture(pointerId); }
  /** Ordered state record (checkpoint/focus/cancel/clock-segment); never an action. */
  state(record: RecordedInputStateRecord, silent = false): RecordedMouseEffect[] {
    // Reconstruction installs the checkpoint; during playback a known live state is authoritative and the
    // checkpoint only replaces unknown state (as blocked history), never cancelling or reasserting a hold.
    if (record.action === 'checkpoint') { if (silent || !this.digital.snapshot().known) this.restore(record.state); return []; }
    if (record.action === 'focus') return this.digital.apply(this.pointer(record.focused ? 'focus' : 'blur'), silent) as RecordedMouseEffect[];
    if (record.action === 'cancel') { const effects = this.neutralize(record.reason); return silent ? [] : effects; }
    return [];
  }
  gap(throughSequence: number, reason: string, silent = false) { return this.digital.apply({ type: 'gap', throughSequence, reason }, silent) as RecordedMouseEffect[]; }
  apply(value: RecordedMouse, silent = false): RecordedMouseEffect[] {
    const d = recordedInputCopy(value, 8192);
    check(this.codecs.get('mouse', 'app-mouse-v1')!.validate(d), 'invalid-input');
    const s = this.digital.snapshot();
    // Neutral evidence (no buttons held) re-establishes a known, re-armed state; that event itself is not replayed.
    if (!silent && !s.known && d.buttons === 0 && ['move', 'up'].includes(d.action)) {
      this.digital.restore({ known: true, keys: [], buttons: 0, captures: [], modifiers: neutralModifiers(), focused: s.focused }); return [];
    }
    return this.digital.apply(d, silent) as RecordedMouseEffect[];
  }
  private pointer(action: 'focus' | 'blur'): RecordedMouse {
    return { type: 'pointer', action, pointerId: 1, button: -1, buttons: 0, modifiers: neutralModifiers(), x: 0, y: 0, width: 1, height: 1, scale: 1, mapping: 'state', mode: 'absolute', wheelX: 0, wheelY: 0, wheelZ: 0, wheelUnit: 'pixel', captureGeneration: 0 };
  }
}
