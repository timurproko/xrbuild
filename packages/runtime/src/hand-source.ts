import { launchParameters } from './launch-parameters.ts';
import { HandInput, type Hand, type HandObservationSink } from './hands.ts';
import { HandCorrectionStage, type CorrectionContext, type CorrectionState } from './hand-correction-stage.ts';
import type { HandCorrectionModule, CorrectionReset } from './hand-correction.ts';
import { handProfile, type HandProfile } from './hand-profile.ts';
import { ALL_CAPABILITIES, type Vec3, type HandCapabilities, type HandsMessage } from './protocol.ts';

export type HandSourcePolicy = 'off' | 'native' | 'webxr';
export function handSourcePolicy(hosted: boolean, search = '', bundled?: unknown): HandSourcePolicy {
  const query = launchParameters(new URLSearchParams(search)).get('app-hand');
  const value = bundled ?? query;
  return value === 'off' || value === 'native' || value === 'webxr' ? value : hosted ? 'native' : 'webxr';
}
/** What a headset page takes as input: WebXR hands and controllers. */
export interface HeadsetInputs {
  hands: boolean;
  controllers: boolean;
  /** far pointing with a tracked hand's target ray and a pinch: only with hands on and a declared `true` */
  handRay: boolean;
  /** how tracked controllers are drawn: models from the app's own files, the simple ray, or no ray line (cursor only) */
  controllerModels: 'realistic' | 'simple' | 'off';
}
/**
 * A headset build's declared inputs (`__APP_XR_INPUTS__`, stamped with the hand policy). Hands need the WebXR hand
 * policy as well; without a declaration (other targets) hands follow that policy and controllers are on. The hand ray
 * is off unless declared `true`, and never on without hands. Controller models are `simple` unless declared, so a page
 * without the stamp never requests model files.
 */
export function headsetInputs(policy: HandSourcePolicy, declared?: unknown): HeadsetInputs {
  const d = declared && typeof declared === 'object' && !Array.isArray(declared) ? declared as Record<string, unknown> : {};
  const hands = policy === 'webxr' && d.hands !== false;
  const controllerModels = d.controllerModels === 'realistic' || d.controllerModels === 'off' ? d.controllerModels : 'simple';
  return { hands, controllers: d.controllers !== false, handRay: hands && d.handRay === true, controllerModels };
}
/** Exactly once, after provider panel conversion and before shared filtering/gestures. */
export function prepareHandFrame(frame: HandsMessage, profile: HandProfile = handProfile()): HandsMessage {
  const { sizeFactor: s, offsetMm: d } = profile;
  if (s === 1 && d.x === 0 && d.y === 0 && d.z === 0) return frame;
  const caps = frame.capabilities ?? ALL_CAPABILITIES;
  return { ...frame, hands: frame.hands.map(hand => {
    const w = hand.keypoints[0];
    const point = (p: Vec3): Vec3 => [w[0] + s * (p[0] - w[0]) + d.x / 1000, w[1] + s * (p[1] - w[1]) + d.y / 1000, w[2] + s * (p[2] - w[2]) + d.z / 1000];
    return { ...hand, keypoints: hand.keypoints.map(point),
      pinchPositions: caps.pinch ? hand.pinchPositions.map(point) : hand.pinchPositions,
      grabPosition: caps.grab ? point(hand.grabPosition) : hand.grabPosition,
      palm: caps.palm ? [point(hand.palm[0]), hand.palm[1], hand.palm[2], hand.palm[3]] as typeof hand.palm : hand.palm };
  }) };
}

export class HandFrameIngress {
  generation = 0;
  capabilities: HandCapabilities = ALL_CAPABILITIES;
  profile: HandProfile = handProfile();
  ready = true;
  private closed = false;
  private correction: HandCorrectionStage | null = null;
  private correctionModule: HandCorrectionModule | null = null;
  private correctionSettingsVersion = 0;
  private configuration = 0;
  private epoch = 0;
  private geometry = 0;
  private resettingInput = false;
  /** Viewer-only: the same tracked frames smoothed by the SDK with correction Off, for Raw comparison. Never feeds input, gestures or meshes. */
  private offViewer: HandInput | null = null;
  private offViewerWanted = false;
  private readonly stopRetirement: () => void;
  onReset: (() => void) | null = null;
  providerIdentity: string | null = null;
  get correctionState(): CorrectionState { return this.correction?.state ?? { state: 'off', reason: '', failures: 0 }; }
  get correctionStage() { return this.correction; }
  configureCorrection(module: HandCorrectionModule | null, settings: Readonly<Record<string, boolean | number | string>> = {}, now?: () => number, settingsVersion = 1): void {
    if (this.closed || !module && !this.correction) return;
    // Same module and settings schema: only values changed, so keep the hands, learned data and filters.
    if (module && module === this.correctionModule && settingsVersion === this.correctionSettingsVersion && this.correction?.configure(settings)) return;
    this.correction?.close(); this.correction = null; this.configuration++; this.offViewer = null;
    this.correctionModule = module; this.correctionSettingsVersion = settingsVersion;
    this.boundary();
    if (module) this.correction = new HandCorrectionStage(module, settings, () => this.boundary(), now, settingsVersion, id => this.input.hasIdentity(id), at => { this.input.sample(at); });
  }
  private resetInput(now: number): void {
    const previous = this.resettingInput; this.resettingInput = true;
    try { this.input.reset(now); } finally { this.resettingInput = previous; }
  }
  private boundary(): void { this.offViewer = null; this.onReset?.(); this.generation++; this.resetInput(this.inputNow()); this.capabilities = ALL_CAPABILITIES; }
  private readonly input: HandInput;
  readonly policy: HandSourcePolicy;
  private inputNow: () => number;
  get inputClock() { return this.inputNow; }
  /** Only this ingress's clock changes; correction CPU/wall-budget measurement is deliberately separate. */
  setInputClock(now: () => number) { this.inputNow = now; }
  silently<T>(work: () => T): T { return this.input.silently(work); }
  constructor(input: HandInput, policy: HandSourcePolicy, inputNow = () => performance.now()) {
    this.input = input; this.policy = policy; this.inputNow = inputNow;
    this.stopRetirement = input.on(event => {
      if (event.type === 'lost' && !this.resettingInput && this.correction?.retireIdentity(event.hand.id)) {
        this.onReset?.(); this.generation++;
      }
    }, true);
  }
  push(source: 'native' | 'webxr', frame: HandsMessage, capturePageMs: number, generation = this.generation, context?: CorrectionContext, observation?: number): boolean {
    if (this.closed || !this.ready || source !== this.policy || generation !== this.generation) return false;
    // Off deliberately remains the original path: no correction capture copy or callback.
    let effective = frame;
    if (this.correction) {
      const processed = this.correction.process(frame, capturePageMs, context ? { ...context, provider: this.providerIdentity ?? context.provider } : { provider: this.providerIdentity ?? source, epoch: String(this.epoch), sequence: frame.seq }, this.generation, this.configuration, this.geometry);
      if (processed === false) return false;
      effective = processed;
    }
    const prepared = prepareHandFrame(effective, this.profile);
    if (this.correction && this.offViewerWanted) {
      this.offViewer ??= new HandInput();
      this.offViewer.push(prepareHandFrame(frame, this.profile), capturePageMs);
    }
    this.capabilities = prepared.capabilities ?? ALL_CAPABILITIES;
    const corrected = this.correction?.output;
    if (corrected) this.input.push(prepared, capturePageMs, { policy: this.correction!.policy,
      held: new Map(corrected.hands.map(h => [h.id, h.provenance.map(p => p.kind === 'held')])) });
    else this.input.push(prepared, capturePageMs, undefined, observation);
    return true;
  }
  /** Only the current accepted pair; original provider coordinates stay distinct from SDK rawKeypoints. */
  comparison(samplePageMs = this.inputNow()) {
    const stage = this.correction, input = stage?.captureInput, output = stage?.output;
    if (!input || !output || !stage?.raw || !this.input.hasCapture(input.capturePageMs, samplePageMs)) return null;
    const rawAdjusted = prepareHandFrame(stage.raw, this.profile), correctedAdjusted = prepareHandFrame(stage.poseFrame(output.hands), this.profile);
    const points = (values: readonly Vec3[]) => Object.freeze(values.map(p => Object.freeze([...p] as Vec3)));
    this.offViewerWanted = true;
    const off = this.offViewer?.sample(samplePageMs) ?? [];
    return Object.freeze({ token: input.token, capturePageMs: input.capturePageMs, hands: Object.freeze(input.hands.map((h, i) => Object.freeze({
      id: h.id, handedness: h.handedness, providerKeypoints: h.keypoints, correctedKeypoints: output.hands[i].keypoints,
      rawAdjustedKeypoints: points(rawAdjusted.hands[i].keypoints), correctedAdjustedKeypoints: points(correctedAdjusted.hands[i].keypoints),
      provenance: output.hands[i].provenance,
      offKeypoints: ((k) => k ? points(k) : null)(off.find(o => o.id === h.id)?.keypoints),
    }))) });
  }
  sample(samplePageMs: number, observe?: HandObservationSink): Hand[] {
    const stage = this.correction, hands = this.input.sample(samplePageMs, stage ? undefined : observe);
    if (!stage?.output || stage.policy !== 'owns-smoothing' || !hands.length) return hands;
    const sampled = stage.sample(samplePageMs);
    if (!sampled) {
      if (stage.raw && stage.captureInput) this.input.push(prepareHandFrame(stage.raw, this.profile), stage.captureInput.capturePageMs);
      return this.input.sample(samplePageMs);
    }
    const prepared = prepareHandFrame(sampled, this.profile);
    return hands.map(h => {
      const keypoints = prepared.hands.find(w => w.id === h.id)?.keypoints;
      if (!keypoints) return h;
      const a = keypoints[4], b = keypoints[8];
      return { ...h, keypoints, tip: b, pinchPoint: a.map((v, i) => (v + b[i]) / 2) as Vec3 };
    });
  }
  reset(now = this.inputNow(), reason: CorrectionReset['reason'] = 'epoch'): void { this.epoch++; if (reason === 'geometry') this.geometry++; this.correction?.reset(reason); this.onReset?.(); this.generation++; this.resetInput(now); this.capabilities = ALL_CAPABILITIES; }
  close(now = this.inputNow()): void { this.stopRetirement(); this.closed = true; this.correction?.close(); this.correction = null; this.reset(now, 'stop'); }
}
