import { correctionDescriptor, type HandCorrectionDescriptor } from './hand-correction-loader.ts';
import { handProfile, object, sameHandGeometry, type HandProfile } from './hand-profile.ts';
export const MSG_HAND_PROFILE = 7, MSG_HAND_PROFILE_ACK = 8, MSG_SET_HAND_PROFILE = 104, MSG_ACK_HAND_PROFILE = 105;
export const PROFILE_MAX_BYTES = 8192;
/** Run-only drawing controls; deliberately outside the portable/saved HandProfile. */
export interface HandDrawing { skeleton: boolean; mesh: boolean; meshStyle: { color: string; brightness: number } | null }
export function handDrawing(value: unknown): HandDrawing {
  if (!object(value) || typeof value.skeleton !== 'boolean' || typeof value.mesh !== 'boolean') throw new Error('Drawing visibility must be boolean');
  const style = value.meshStyle;
  if (style !== null && (!object(style) || typeof style.color !== 'string' || !/^#[a-f0-9]{6}$/i.test(style.color)
    || typeof style.brightness !== 'number' || !Number.isFinite(style.brightness) || style.brightness < 0 || style.brightness > 2)) throw new Error('Invalid mesh color or brightness');
  return { skeleton: value.skeleton, mesh: value.mesh, meshStyle: style === null ? null : { color: style.color as string, brightness: style.brightness as number } };
}
export interface HandProfileEnvelope { version: 1; runId: string; sequence: number; revision: string; profile: HandProfile; drawing?: HandDrawing; correction?: HandCorrectionDescriptor | null }
export type HandProfileAck = Pick<HandProfileEnvelope, 'runId' | 'sequence' | 'revision'> & { correction?: { version: 1; key: string; generation: number; state: string; reason: string; status?: string } };
export function profileEnvelope(value: unknown): HandProfileEnvelope {
  if (!object(value) || value.version !== 1 || typeof value.runId !== 'string' || !/^[a-zA-Z0-9-]{16,80}$/.test(value.runId)
    || !Number.isSafeInteger(value.sequence) || (value.sequence as number) < 0 || typeof value.revision !== 'string' || !/^[a-f0-9]{64}$/.test(value.revision)
    || !object(value.profile) || value.profile.version !== 1) throw new Error('Invalid Hands profile envelope');
  return { version: 1, runId: value.runId, sequence: value.sequence as number, revision: value.revision, profile: handProfile(value.profile), ...(value.drawing === undefined ? {} : { drawing: handDrawing(value.drawing) }), ...(value.correction === undefined ? {} : { correction: correctionDescriptor(value.correction) }) };
}
export function encodeProfileControl(type: number, value: unknown): ArrayBuffer {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  if (bytes.length > PROFILE_MAX_BYTES) throw new Error('Hands control is oversized');
  const out = new Uint8Array(16 + bytes.length); out[0] = type; out[1] = 2; out.set(bytes, 16); return out.buffer;
}
export function decodeProfileControl(data: ArrayBuffer, type: number): unknown {
  const b = new Uint8Array(data);
  if (b.length <= 16 || b.length > 16 + PROFILE_MAX_BYTES || b[0] !== type || b[1] !== 2) return null;
  try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(b.subarray(16))); } catch { return null; }
}
const sameRevision = (v: unknown, e: Pick<HandProfileEnvelope, 'runId' | 'sequence' | 'revision'>): boolean => object(v) && v.runId === e.runId && v.sequence === e.sequence && v.revision === e.revision;
export const matchesProfileAck = (v: unknown, e: HandProfileAck | HandProfileEnvelope): boolean => {
  if (!sameRevision(v, e)) return false;
  if (!('profile' in e) || !e.correction) return true;
  const proof = object(v) && v.correction;
  return object(proof) && proof.version === 1 && proof.key === e.correction.key && proof.generation === e.sequence && ['off', 'ready', 'active', 'bypassed', 'failed'].includes(String(proof.state)) && typeof proof.reason === 'string' && proof.reason.length <= 256 && (proof.status === undefined || ['converged', 'stalled', 'budget-exhausted', 'insufficient-measurements'].includes(String(proof.status)));
};
/** Run binding is supplied by trusted launch metadata, never adopted from an incoming message. */
export class HandProfileReceiver {
  private current: HandProfileEnvelope | null = null;
  private pending: HandProfileEnvelope | null = null;
  private closed = false;
  readonly runId: string;
  private apply: (profile: HandProfile, geometryChanged: boolean, drawing: HandDrawing | undefined, envelope: HandProfileEnvelope) => void;
  private prepare?: (envelope: HandProfileEnvelope) => Promise<void>;
  private prepared = true;
  get applied() { return this.current; }
  private ack: (e: HandProfileAck) => void;
  constructor(runId: string, apply: (profile: HandProfile, geometryChanged: boolean, drawing: HandDrawing | undefined, envelope: HandProfileEnvelope) => void, ack: (e: HandProfileAck) => void, prepare?: (envelope: HandProfileEnvelope) => Promise<void>) { this.runId = runId; this.apply = apply; this.ack = ack; this.prepare = prepare; }
  receive(value: unknown): boolean {
    if (this.closed) return false;
    let e: HandProfileEnvelope; try { e = profileEnvelope(value); } catch { return false; }
    if (e.runId !== this.runId) return false;
    if (this.current && sameRevision(e, this.current)) { this.ack({ runId: this.current.runId, sequence: this.current.sequence, revision: this.current.revision }); return false; }
    if (e.sequence <= Math.max(this.current?.sequence ?? -1, this.pending?.sequence ?? -1)) return false;
    if (e.correction && !this.prepare) return false;
    this.pending = e; this.prepared = e.correction === undefined || !this.prepare;
    if (!this.prepared) void this.prepare!(e).then(() => { if (!this.closed && this.pending === e) this.prepared = true; }).catch(() => { if (this.pending === e) this.pending = null; });
    return true;
  }
  flush(): void {
    if (this.closed || !this.pending || !this.prepared) return;
    const e = this.pending; this.pending = null;
    this.apply(e.profile, !!this.current && !sameHandGeometry(this.current.profile, e.profile), e.drawing, e);
    this.current = e; this.ack({ runId: e.runId, sequence: e.sequence, revision: e.revision });
  }
  close(): void { this.closed = true; this.pending = null; }
}
