import { correctionCaptureInput, correctionProcessOutput, correctionSampleOutput, correctionFilteringPolicy, HAND_CORRECTION_ALLOWANCE_MS,
  type HandCorrectionModule, type HandCorrectionInstance, type CorrectionReadouts, type CorrectionCaptureInput, type CorrectionPoseHand, type CheckedCorrectionCapture, type CorrectionReset, type CorrectionToken } from './hand-correction.ts';
import type { HandsMessage, Vec3 } from './protocol.ts';
import type { CorrectionQuaternion } from './hand-correction.ts';

export interface CorrectionContext { provider: string; epoch: string; sequence?: number; mappingUncertaintyMs?: number | null }
export interface CorrectionState { state: 'off' | 'active' | 'bypassed' | 'failed'; reason: string; failures: number; status?: string; durationMs?: number }
/** One frame's 2 ms allowance, shared by the stages that run on it: each spends what it used, the next gets what is left. */
export interface CorrectionBudget { remainingMs(): number; spend(ms: number): void }
/**
 * Trackers report scores a little over 1 (up to 1.04 on the rig recording), which the capture contract refuses: three
 * such frames in a row would latch the layer off. The module sees them as 1; the frame handed on keeps the tracker's score.
 */
const moduleScore = (score: number): number => Number.isFinite(score) && score > 1 ? 1 : score;
export class HandCorrectionStage {
  state: CorrectionState = { state: 'off', reason: '', failures: 0 };
  readonly policy;
  private instance: HandCorrectionInstance | null = null;
  private input: CorrectionCaptureInput | null = null;
  output: CheckedCorrectionCapture | null = null;
  raw: HandsMessage | null = null;
  private failures = 0;
  /**
   * Whether the current run of failures includes a failed sample. A good capture ends a run of capture failures, even
   * when no frame was drawn between them (a busy page at startup); a run that includes a failed sample ends only at a
   * good sample, so a module whose every sample fails still latches although each capture before it succeeds.
   */
  private sampleFailed = false;
  private sequence = -1;
  private capture = -Infinity;
  private owner = '';
  private epoch = '';
  private sides = new Map<number, number>();
  /** Post-filter only: the newest joint rotations per hand, refreshed by every capture constrained and every shown sample. */
  private rotations = new Map<number, { rotations: readonly CorrectionQuaternion[]; thumbRestFrame?: CorrectionQuaternion }>();
  /** Post-filter only: each hand's newest constrained capture joints, which the viewer's comparison draws as the corrected skeleton. */
  private constrained = new Map<number, { keypoints: Vec3[]; provenance: CheckedCorrectionCapture['hands'][number]['provenance'] }>();
  private references = new Map<number, Map<number, { at: number; supported: boolean[] }>>();
  private token: CorrectionToken = { provider: 'unstarted', epoch: 'unstarted', sequence: 0, ingressGeneration: 0, geometryGeneration: 0, configurationGeneration: 0 };
  private readonly boundary: () => void;
  private readonly now: () => number;
  private readonly hasTrack: (id: number) => boolean;
  private readonly expireTracks: (capturePageMs: number) => void;
  private readonly budget: CorrectionBudget | null;
  constructor(privateModule: HandCorrectionModule, settings: Readonly<Record<string, boolean | number | string>>, boundary: () => void, now = () => performance.now(), settingsVersion = 1, hasTrack: (id: number) => boolean = () => false, expireTracks: (capturePageMs: number) => void = () => {}, budget: CorrectionBudget | null = null) {
    this.budget = budget; this.boundary = boundary; this.now = now; this.hasTrack = hasTrack; this.expireTracks = expireTracks;
    this.policy = correctionFilteringPolicy(privateModule.filteringPolicy);
    try {
      const instance = privateModule.create({ version: 1, settingsVersion, settings: Object.freeze({ ...settings }) });
      if (!instance || ['process', 'sample', 'reset', 'dispose'].some(k => typeof instance[k as keyof HandCorrectionInstance] !== 'function') || instance.configure !== undefined && typeof instance.configure !== 'function') throw new Error('Invalid synchronous correction instance');
      this.instance = instance;
    }
    catch { this.state = { state: 'failed', reason: 'Correction could not start', failures: 3 }; }
  }
  get captureInput() { return this.input; }
  /** What the layer reports about itself for its card; null when it reports nothing or has failed. */
  readouts(): CorrectionReadouts | null {
    if (!this.instance?.readouts || this.state.state === 'failed') return null;
    try { return this.instance.readouts(); } catch { return null; }
  }
  /** Charges `ms` to the shared allowance (or the stage's own) and says whether it was more than what was left. */
  private overran(ms: number): boolean {
    const allowance = this.budget?.remainingMs() ?? HAND_CORRECTION_ALLOWANCE_MS;
    this.budget?.spend(ms);
    return ms > allowance;
  }
  /**
   * Applies new settings to the live instance without a reset. False means the module cannot take them in place
   * (no configure, a failed or retired instance, or configure threw) and the caller must rebuild the stage.
   */
  configure(settings: Readonly<Record<string, boolean | number | string>>): boolean {
    if (!this.instance?.configure || this.state.state === 'failed') return false;
    try { this.instance.configure(Object.freeze({ ...settings })); return true; } catch { return false; }
  }
  /** False means duplicate/retired capture; null means current raw fallback. */
  process(frame: HandsMessage, capturePageMs: number, context: CorrectionContext, generation: number, configuration: number, geometryGeneration = generation): HandsMessage | false {
    if (this.owner && this.owner !== context.provider) this.reset('source');
    else if (this.epoch && this.epoch !== context.epoch) this.reset('epoch');
    this.owner = context.provider; this.epoch = context.epoch;
    const seq = context.sequence ?? this.sequence + 1;
    if (!Number.isSafeInteger(seq) || seq < 0 || !Number.isFinite(capturePageMs)) return false;
    if (seq <= this.sequence || capturePageMs === this.capture) return false;
    if (capturePageMs < this.capture) { this.reset('clock'); this.boundary(); return false; }
    // Admission precedes expiry: a stale/duplicate packet cannot retire a live SDK identity.
    this.expireTracks(capturePageMs);
    this.sequence = seq; this.capture = capturePageMs;
    this.token = { provider: context.provider, epoch: context.epoch, sequence: seq, ingressGeneration: generation, geometryGeneration, configurationGeneration: configuration };
    const present = new Map(frame.hands.map(h => [h.id, h.handedness]));
    for (const [id, side] of this.sides) if (!present.has(id) || present.get(id) !== side) {
      this.retireIdentity(id);
      if (present.has(id)) this.boundary();
    }
    // A numeric ID returning during SDK grace must not inherit its retired filter/gesture track.
    if ([...present.keys()].some(id => !this.sides.has(id) && this.hasTrack(id))) this.boundary();
    this.sides = present;
    this.output = null; this.input = null;
    // A post-filter module never rewrites the frame, so the stage reads it in place instead of copying every frame.
    this.raw = this.policy === 'post-filter' ? frame : structuredClone(frame);
    if (!frame.hands.length) { this.reset('identity'); return this.raw ?? frame; }
    if (!this.instance || this.failures >= 3 || this.state.state === 'failed' || this.policy === 'post-filter') return this.raw;
    try {
      const previous = this.references;
      this.input = correctionCaptureInput({ version: 1, token: this.token, capturePageMs, arrivalPageMs: this.now(), mappingUncertaintyMs: context.mappingUncertaintyMs ?? null,
        providerCaptureMs: frame.captureTimeMs, providerPublicationMs: frame.hostTimeMs,
        hands: frame.hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, observations: h.scores.map((score, j) => {
          const supported = Number.isFinite(score) && score > 0;
          const old = [...(previous.get(h.id)?.values() ?? [])].reverse().find(r => r.supported[j]);
          return { score: moduleScore(score), supported, supportedCapturePageMs: supported ? capturePageMs : old?.at ?? null };
        }) })) });
      for (const hand of this.input.hands) {
        const refs = this.references.get(hand.id) ?? new Map(); this.references.set(hand.id, refs);
        refs.set(seq, { at: capturePageMs, supported: hand.observations.map(o => o.supported === true) });
        for (const [s, r] of refs) if (capturePageMs - r.at > 400 || refs.size > 256) refs.delete(s);
      }
      const start = this.now(), result = correctionProcessOutput(this.input, this.instance.process(this.input));
      if (!('available' in result)) this.checkHeld(result);
      const durationMs = this.now() - start;
      if (this.overran(durationMs)) throw new Error('overrun');
      if ('available' in result) {
        this.transition(false); this.state = { state: 'bypassed', reason: 'Insufficient measurements', failures: this.failures, status: result.status, durationMs };
        return this.raw;
      }
      this.transition(true); this.output = result;
      if (!this.sampleFailed) this.failures = 0;
      this.state = { state: 'active', reason: '', failures: this.failures, status: result.status, durationMs };
      return this.poseFrame(result.hands);
    } catch { this.fail(); return this.raw!; }
  }
  private checkHeld(result: { hands: CheckedCorrectionCapture['hands'] | import('./hand-correction.ts').CorrectionSampleOutput['hands'] }): void {
    for (const h of result.hands) for (const [j, p] of h.provenance.entries()) if (p.kind === 'held') {
      const ref = p.heldFrom && this.references.get(h.id)?.get(p.heldFrom.sequence);
      if (!ref || ref.at !== p.heldFrom!.capturePageMs || !ref.supported[j]) throw new Error('Invalid held reference');
    }
  }
  poseFrame(hands: readonly { keypoints: readonly (readonly number[])[] }[]): HandsMessage {
    return { ...this.raw!, hands: this.raw!.hands.map((h, i) => ({ ...h, keypoints: hands[i].keypoints.map(p => [...p] as Vec3) })) };
  }
  /** `displayLeadMs`: how far `samplePageMs` lies past the page's draw (see CorrectionSampleRequest). */
  sample(samplePageMs: number, displayLeadMs?: number): HandsMessage | null {
    if (!this.output || !this.input || !this.instance || this.policy !== 'owns-smoothing') return null;
    try {
      const request = displayLeadMs === undefined ? { token: this.input.token, samplePageMs } : { token: this.input.token, samplePageMs, displayLeadMs };
      const start = this.now(), result = correctionSampleOutput(this.input, this.instance.sample(request), samplePageMs);
      this.checkHeld(result);
      if (this.overran(this.now() - start)) throw new Error('overrun');
      this.failures = 0; this.sampleFailed = false; this.state = { ...this.state, failures: 0 };
      return this.poseFrame(result.hands);
    } catch { this.sampleFailed = true; this.fail(); return null; }
  }
  /**
   * Post-filter only: one hand's joints at capture, after the SDK filter or after Smoothing. Returns the constrained
   * joints, or null to keep the incoming ones (module bypassed, latched, or it had nothing to say about this hand).
   */
  constrainCapture(hand: { id: number; handedness: number; keypoints: readonly (readonly number[])[]; scores: readonly number[] }, capturePageMs: number): Vec3[] | null {
    if (this.policy !== 'post-filter' || !this.instance || this.failures >= 3 || this.state.state === 'failed') return null;
    try {
      const input = correctionCaptureInput({ version: 1, token: this.token, capturePageMs, arrivalPageMs: this.now(), mappingUncertaintyMs: null,
        providerCaptureMs: this.raw?.captureTimeMs ?? capturePageMs, providerPublicationMs: this.raw?.hostTimeMs ?? capturePageMs,
        hands: [{ id: hand.id, handedness: hand.handedness, keypoints: hand.keypoints, observations: hand.scores.map(score => {
          const supported = Number.isFinite(score) && score > 0;
          return { score: Number.isFinite(score) ? moduleScore(score) : null, supported, supportedCapturePageMs: supported ? capturePageMs : null };
        }) }] });
      const start = this.now(), result = correctionProcessOutput(input, this.instance.process(input));
      const durationMs = this.now() - start;
      if (this.overran(durationMs)) throw new Error('overrun');
      if ('available' in result) return null;
      if (result.hands[0].provenance.some(p => p.kind === 'held')) throw new Error('Invalid held reference');
      this.failures = 0; this.state = { state: 'active', reason: '', failures: 0, status: result.status, durationMs };
      // A hand the layer leaves as measured (side unknown, palm unmeasured) must not keep an older capture's frames.
      this.keepJointFrames(result.hands[0]);
      const keypoints = result.hands[0].keypoints.map(p => [...p] as Vec3);
      this.constrained.set(hand.id, { keypoints, provenance: result.hands[0].provenance });
      return keypoints;
    } catch { this.fail(); return null; }
  }
  /** Post-filter only: the newest capture the layer constrained for a hand, with the capture time and token it belongs to. */
  constrainedCapture(id: number) { const c = this.constrained.get(id); return c ? { ...c, token: this.token, capturePageMs: this.capture } : null; }
  /** Post-filter only: the joints shown at `samplePageMs`, each hand constrained; null keeps them as they are. */
  constrainSample(hands: readonly { id: number; handedness: -1 | 0 | 1; keypoints: readonly (readonly number[])[] }[], samplePageMs: number): Map<number, Vec3[]> | null {
    if (this.policy !== 'post-filter' || !this.instance || this.failures >= 3 || this.state.state === 'failed' || !hands.length) return null;
    try {
      const capture = Number.isFinite(this.capture) ? this.capture : samplePageMs;
      const input = correctionCaptureInput({ version: 1, token: this.token, capturePageMs: capture, arrivalPageMs: this.now(), mappingUncertaintyMs: null,
        providerCaptureMs: this.raw?.captureTimeMs ?? capture, providerPublicationMs: this.raw?.hostTimeMs ?? capture,
        hands: hands.map(h => ({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, observations: h.keypoints.map(() => ({ score: 1, supported: true, supportedCapturePageMs: capture })) })) });
      const start = this.now(), result = correctionSampleOutput(input, this.instance.sample({ token: this.token, samplePageMs, hands: input.hands }), samplePageMs);
      if (this.overran(this.now() - start)) throw new Error('overrun');
      if (result.hands.some(h => h.provenance.some(p => p.kind === 'held'))) throw new Error('Invalid held reference');
      this.failures = 0; this.state = { ...this.state, state: 'active', failures: 0 };
      for (const h of result.hands) this.keepJointFrames(h);
      return new Map(result.hands.map(h => [h.id, h.keypoints.map(p => [...p] as Vec3)]));
    } catch { this.fail(); return null; }
  }
  private keepJointFrames({ id, rotations, thumbRestFrame }: CorrectionPoseHand): void {
    if (rotations) this.rotations.set(id, { rotations, thumbRestFrame });
    else this.rotations.delete(id);
  }
  jointFrameSample(handId: number) { return this.rotations.get(handId); }
  jointRotations(handId: number): readonly CorrectionQuaternion[] | undefined { return this.jointFrameSample(handId)?.rotations; }
  private transition(active: boolean): void {
    // A post-filter stage runs inside the SDK's own push, which a boundary would reset mid-frame; it never changes the pose's owner.
    if (this.policy !== 'post-filter' && (this.state.state === 'active') !== active) this.boundary();
  }
  private fail(): void {
    this.transition(false); this.output = null; this.failures++;
    this.invokeReset('failure'); this.references.clear(); this.rotations.clear(); this.constrained.clear();
    this.state = { state: this.failures >= 3 ? 'failed' : 'bypassed', reason: this.failures >= 3 ? 'Correction failed; using raw skeleton' : 'Correction bypassed; using raw skeleton', failures: this.failures };
  }
  private invokeReset(reason: CorrectionReset['reason'], handId?: number): void {
    try { this.instance?.reset({ reason, token: this.token, ...(handId === undefined ? {} : { handId }) }); }
    catch { this.failures = 3; this.output = null; this.retire(); this.state = { state: 'failed', reason: 'Correction reset failed; using raw skeleton', failures: 3 }; }
  }
  /** Called by SDK retirement, not inferred only from the most recent packet's hand set. */
  retireIdentity(handId: number): boolean {
    if (!this.sides.delete(handId)) return false;
    this.references.delete(handId); this.rotations.delete(handId); this.constrained.delete(handId); this.output = null; this.input = null;
    if (this.state.state !== 'failed') this.invokeReset('identity', handId);
    return true;
  }
  reset(reason: CorrectionReset['reason'] = 'epoch'): void {
    const recovery = reason === 'epoch' || reason === 'source' || reason === 'configuration' || reason === 'stop';
    // Loss/geometry clears temporal data, never re-enters a latched module's callbacks.
    if (recovery || this.state.state !== 'failed') this.invokeReset(reason); this.output = null; this.input = null; this.references.clear(); this.rotations.clear(); this.constrained.clear(); this.sides.clear(); this.sequence = -1; this.capture = -Infinity;
    this.owner = ''; this.epoch = '';
    if (recovery) {
      if (this.instance) { this.failures = 0; this.sampleFailed = false; this.state = { state: 'off', reason: '', failures: 0 }; }
    }
  }
  private retire(): void { const instance = this.instance; this.instance = null; try { instance?.dispose(); } catch { this.failures = 3; } }
  close(): void { this.reset('stop'); this.retire(); this.raw = null; this.state = { state: 'off', reason: '', failures: 0 }; }
}
