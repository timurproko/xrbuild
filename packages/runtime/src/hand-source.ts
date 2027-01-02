import { HandInput, type Hand, type HandObservationSink } from './hands.ts';
import { DEFAULT_DISPLAY_LEAD_MS } from './display-lead.ts';
import { HandCorrectionStage, type CorrectionContext, type CorrectionState, type CorrectionBudget } from './hand-correction-stage.ts';
import { HAND_CORRECTION_ALLOWANCE_MS, type HandCorrectionModule, type CorrectionReset } from './hand-correction.ts';
import { handProfile, type HandProfile } from './hand-profile.ts';
import { ENVIRONMENT_PRESETS, resolveEnvironment, type EnvironmentChoice, type HdrEnvironmentChoice } from './xr-environment.ts';
import { handDotOn, resolvePointerLook, type PointerLook } from './pointer-look.ts';
import { ALL_CAPABILITIES, type Vec3, type HandCapabilities, type HandsMessage } from './protocol.ts';

export type HandSourcePolicy = 'off' | 'native' | 'webxr';
export function handSourcePolicy(hosted: boolean, search = '', bundled?: unknown): HandSourcePolicy {
  const query = new URLSearchParams(search).get('app-hand');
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
  /** each controller's beam: on with `simple`, off with `off`, and with `realistic` unless declared `false` */
  controllerRay: boolean;
  /** the ray's colour and the dot's look (`PointerLook`), whole */
  pointer: PointerLook;
  /**
   * A Run from the panel: Hands and Controllers change while the app plays, so the session always asks for hand tracking
   * (optional) and attaches controllers, and each input is gated in software from the live value.
   */
  live: boolean;
  /** what the session shows behind the app; absent on a page the panel did not stamp, which keeps the app's own `xr.mode` */
  mode?: 'vr' | 'mr';
  /** the Color VR shows or the look MR shows over the room; absent keeps the app's own background */
  environment?: EnvironmentChoice | HdrEnvironmentChoice;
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
  const saved = resolveEnvironment(d.environment);
  const preset = ENVIRONMENT_PRESETS.find(item => item.id === d.testEnvironment);
  const environment = preset ? { view: 'hdr' as const, preset: preset.id, ...saved } : saved;
  const controllerModels = d.controllerModels === 'realistic' || d.controllerModels === 'off' ? d.controllerModels : 'simple';
  return { hands, controllers: d.controllers !== false, handRay: hands && d.handRay === true, controllerModels, controllerRay: controllerRayOn(controllerModels, d.controllerRay),
    live: d.live === true, ...(d.mode === 'vr' || d.mode === 'mr' ? { mode: d.mode } : {}), ...(environment ? { environment } : {}), pointer: resolvePointerLook(d.pointer) };
}
/** A controller's beam: `simple` is the beam alone and `off` neither model nor beam; only a realistic model drops it, with `controllerRay: false`. */
export function controllerRayOn(controllerModels: HeadsetInputs['controllerModels'], controllerRay: unknown): boolean {
  return controllerModels === 'simple' || controllerModels === 'realistic' && controllerRay !== false;
}
/** Whether hands point at controls out of reach: with the hand ray, or with a hand's dot and no beam. */
export function handsAim(inputs: Pick<HeadsetInputs, 'hands' | 'handRay' | 'pointer'>): boolean {
  return inputs.hands && (inputs.handRay || handDotOn(inputs.pointer, inputs.handRay));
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
  /**
   * The post-filter layer (Constraints). Listed after the layer above, or alone, it runs on the final joints, after the SDK
   * filter or that layer; listed before it, it runs on each measured capture and that layer works on the joints it makes.
   */
  private constraints: HandCorrectionStage | null = null;
  /** Constraints is listed before the Smoothing-place layer and both run, so the Smoothing-place layer is the last one. */
  private constraintsFirst = false;
  private constraintsModule: HandCorrectionModule | null = null;
  private constraintsSettingsVersion = 0;
  /** What the layers of this push or sample have used of their one shared allowance. */
  private spentMs = 0;
  private readonly budget: CorrectionBudget = { remainingMs: () => Math.max(0, HAND_CORRECTION_ALLOWANCE_MS - this.spentMs), spend: ms => { this.spentMs += ms; } };
  private configuration = 0;
  private epoch = 0;
  private geometry = 0;
  private resettingInput = false;
  /** Viewer-only: the same tracked frames smoothed by the SDK with correction Off, for Raw comparison. Never feeds input, gestures or meshes. */
  private offViewer: HandInput | null = null;
  private offViewerWanted = false;
  /** Viewer-only, while both layers run: the first layer's own hands (see layerSample). Never feeds input, gestures or meshes. */
  private layerViewer: HandInput | null = null;
  private layerViewerWanted = false;
  private smoothedSample: { samplePageMs: number; hands: Hand[] } | null = null;
  private readonly stopRetirement: () => void;
  onReset: (() => void) | null = null;
  providerIdentity: string | null = null;
  /** The stack's state: the first layer that is not running well, else the last layer that runs. */
  get correctionState(): CorrectionState {
    const layers = (this.constraintsLead ? [this.constraints, this.correction] : [this.correction, this.constraints]).filter((s): s is HandCorrectionStage => !!s);
    return layers.find(s => s.state.state === 'failed' || s.state.state === 'bypassed')?.state ?? layers.at(-1)?.state ?? { state: 'off', reason: '', failures: 0 };
  }
  get correctionStage() { return this.correction; }
  /** The post-filter layer's stage, whose joint rotations and state are read from here. */
  get constraintsStage() { return this.constraints; }
  /**
   * The hand's 21 joint quaternions, with the thumb's rest frame, from the layer chain's final output: only the post-filter
   * layer supplies them, and only while it is the last layer. Undefined when the last layer supplies none, it is latched,
   * the side is unknown or the palm is unmeasured. Any other unsolved joint carries the palm frame.
   */
  readonly jointFrameSample = (id: number) => this.constraintsLead ? undefined : this.constraints?.jointFrameSample(id);
  readonly jointFrames = (id: number) => this.jointFrameSample(id)?.rotations;
  /**
   * Chooses the one correction a picker offers. A post-filter module runs as the constraints layer on its own; any
   * other module replaces both layers, as selecting it always has.
   */
  configureCorrection(module: HandCorrectionModule | null, settings: Readonly<Record<string, boolean | number | string>> = {}, now?: () => number, settingsVersion = 1): void {
    this.configureCorrectionLayers(module ? [{ module, settings, settingsVersion }] : [], now);
  }
  /**
   * Sets the whole stack, run in the order given. There is one layer per place, the first given: the Smoothing place (any
   * module that is not post-filter) and the Constraints place (post-filter). A layer is kept running as it is when only its
   * values changed; a layer left out of the list stops. A new order restarts tracked hands once, as any layer change does.
   */
  configureCorrectionLayers(layers: readonly { module: HandCorrectionModule; settings?: Readonly<Record<string, boolean | number | string>>; settingsVersion?: number }[], now?: () => number): void {
    const smoothing = layers.findIndex(l => l.module.filteringPolicy !== 'post-filter'), post = layers.findIndex(l => l.module.filteringPolicy === 'post-filter');
    const first = layers[smoothing], last = layers[post];
    this.setConstraintsFirst(!!first && !!last && post < smoothing);
    this.configureCorrectionStage(first?.module ?? null, first?.settings, now, first?.settingsVersion);
    this.configureConstraints(last?.module ?? null, last?.settings, now, last?.settingsVersion);
  }
  /** Constraints runs before a running Smoothing-place layer, which is then the last layer. */
  private get constraintsLead(): boolean { return this.constraintsFirst && !!this.constraints && !!this.correction; }
  private setConstraintsFirst(value: boolean): void {
    if (this.closed || value === this.constraintsFirst) return;
    const running = this.constraintsLead;
    this.constraintsFirst = value;
    if (running === this.constraintsLead) return;
    // Each layer now gets other joints than the ones it learned from, so both start over, as at a configuration change.
    this.configuration++; this.correction?.reset('configuration'); this.constraints?.reset('configuration');
    this.boundary();
    this.installFinalizer();
  }
  /** Constraints is the last step of every SDK capture (its finalizer) only while it is the last layer. */
  private installFinalizer(): void {
    const stage = this.constraints;
    this.input.finalizer = stage && !this.constraintsLead ? (id, handedness, keypoints, scores, capturePageMs) => stage.constrainCapture({ id, handedness, keypoints, scores }, capturePageMs) : null;
  }
  /** Sets or clears the constraints layer alone, leaving the smoothing or pre-filter correction as it is. */
  configureConstraints(module: HandCorrectionModule | null, settings: Readonly<Record<string, boolean | number | string>> = {}, now?: () => number, settingsVersion = 1): void {
    if (this.closed || !module && !this.constraints) return;
    if (module && module === this.constraintsModule && settingsVersion === this.constraintsSettingsVersion && this.constraints?.configure(settings)) return;
    this.constraints?.close(); this.constraints = null; this.configuration++; this.offViewer = null; this.layerViewer = null;
    this.constraintsModule = module; this.constraintsSettingsVersion = settingsVersion;
    this.boundary();
    if (module) this.constraints = new HandCorrectionStage(module, settings, () => this.boundary(), now, settingsVersion, id => this.input.hasIdentity(id), () => {}, this.budget);
    this.installFinalizer();
  }
  private configureCorrectionStage(module: HandCorrectionModule | null, settings: Readonly<Record<string, boolean | number | string>> = {}, now?: () => number, settingsVersion = 1): void {
    if (this.closed || !module && !this.correction) return;
    // Same module and settings schema: only values changed, so keep the hands, learned data and filters.
    if (module && module === this.correctionModule && settingsVersion === this.correctionSettingsVersion && this.correction?.configure(settings)) return;
    this.correction?.close(); this.correction = null; this.configuration++; this.offViewer = null; this.layerViewer = null;
    this.correctionModule = module; this.correctionSettingsVersion = settingsVersion;
    this.boundary();
    if (module) this.correction = new HandCorrectionStage(module, settings, () => this.boundary(), now, settingsVersion, id => this.input.hasIdentity(id), at => { this.input.expire(at); }, this.budget);
    this.installFinalizer();
  }
  private resetInput(now: number): void {
    const previous = this.resettingInput; this.resettingInput = true;
    try { this.input.reset(now); } finally { this.resettingInput = previous; }
  }
  private boundary(): void { this.offViewer = null; this.layerViewer = null; this.smoothedSample = null; this.onReset?.(); this.generation++; this.resetInput(this.inputNow()); this.capabilities = ALL_CAPABILITIES; }
  private readonly input: HandInput;
  readonly policy: HandSourcePolicy;
  private inputNow: () => number;
  get inputClock() { return this.inputNow; }
  /** Only this ingress's clock changes; correction CPU/wall-budget measurement is deliberately separate. */
  setInputClock(now: () => number) { this.inputNow = now; }
  silently<T>(work: () => T): T { return this.input.silently(work); }
  private leadMs = DEFAULT_DISPLAY_LEAD_MS;
  /** HandInput.displayLeadMs for the input and its viewer-only copies, which sample at the same display time. */
  get displayLeadMs(): number { return this.leadMs; }
  set displayLeadMs(ms: number) {
    this.leadMs = ms;
    for (const input of [this.input, this.offViewer, this.layerViewer]) if (input) input.displayLeadMs = ms;
  }
  private viewer(): HandInput { const input = new HandInput(); input.displayLeadMs = this.leadMs; return input; }
  constructor(input: HandInput, policy: HandSourcePolicy, inputNow = () => performance.now()) {
    this.input = input; this.policy = policy; this.inputNow = inputNow;
    this.stopRetirement = input.on(event => {
      if (event.type === 'lost' && !this.resettingInput) {
        this.constraints?.retireIdentity(event.hand.id);
        if (this.correction?.retireIdentity(event.hand.id)) { this.onReset?.(); this.generation++; }
      }
    }, true);
  }
  push(source: 'native' | 'webxr', frame: HandsMessage, capturePageMs: number, generation = this.generation, context?: CorrectionContext, observation?: number): boolean {
    if (this.closed || !this.ready || source !== this.policy || generation !== this.generation) return false;
    this.spentMs = 0;
    // Off deliberately remains the original path: no correction capture copy or callback.
    let effective = frame;
    if (this.constraints && this.constraints.process(frame, capturePageMs, context ? { ...context, provider: this.providerIdentity ?? context.provider } : { provider: this.providerIdentity ?? source, epoch: String(this.epoch), sequence: frame.seq }, this.generation, this.configuration, this.geometry) === false) return false;
    if (this.correction) {
      const led = this.constraintsLead ? this.constrainFrame(frame, capturePageMs) : null;
      const processed = this.correction.process(led ?? frame, capturePageMs, context ? { ...context, provider: this.providerIdentity ?? context.provider } : { provider: this.providerIdentity ?? source, epoch: String(this.epoch), sequence: frame.seq }, this.generation, this.configuration, this.geometry);
      if (processed === false) return false;
      effective = processed;
      if (led && this.layerViewerWanted) (this.layerViewer ??= this.viewer()).push(prepareHandFrame(led, this.profile), capturePageMs);
    }
    const prepared = prepareHandFrame(effective, this.profile);
    if ((this.correction || this.constraints) && this.offViewerWanted) {
      this.offViewer ??= this.viewer();
      this.offViewer.push(prepareHandFrame(frame, this.profile), capturePageMs);
    }
    this.capabilities = prepared.capabilities ?? ALL_CAPABILITIES;
    const corrected = this.correction?.output, policy = this.correction?.policy;
    if (corrected && policy && policy !== 'post-filter') this.input.push(prepared, capturePageMs, { policy,
      held: new Map(corrected.hands.map(h => [h.id, h.provenance.map(p => p.kind === 'held')])) }, undefined, this.inputNow());
    else this.input.push(prepared, capturePageMs, undefined, observation, this.inputNow());
    return true;
  }
  /** Constraints first: each hand of a measured frame with the joints the layer makes of it; a hand it leaves alone stays as measured. */
  private constrainFrame(frame: HandsMessage, capturePageMs: number): HandsMessage {
    const stage = this.constraints!;
    return { ...frame, hands: frame.hands.map(h => {
      const keypoints = stage.constrainCapture({ id: h.id, handedness: h.handedness, keypoints: h.keypoints, scores: h.scores }, capturePageMs);
      return keypoints ? { ...h, keypoints } : h;
    }) };
  }
  /** Only the current accepted pair; original provider coordinates stay distinct from SDK rawKeypoints. */
  comparison(samplePageMs = this.inputNow()) {
    if (!this.correction && this.constraints) return this.constraintsComparison(samplePageMs);
    const stage = this.correction, input = stage?.captureInput, output = stage?.output, lead = this.constraintsLead;
    // With Constraints first the Smoothing-place stage saw constrained joints; the provider's own frame is the one Constraints kept.
    const provider = lead ? this.constraints!.raw : stage?.raw;
    if (!input || !output || !stage?.raw || !provider || !this.input.hasCapture(input.capturePageMs, samplePageMs)) return null;
    const rawAdjusted = prepareHandFrame(provider, this.profile), correctedAdjusted = prepareHandFrame(stage.poseFrame(output.hands), this.profile);
    const points = (values: readonly Vec3[]) => Object.freeze(values.map(p => Object.freeze([...p] as Vec3)));
    this.offViewerWanted = true;
    const off = this.offViewer?.sample(samplePageMs) ?? [];
    return Object.freeze({ token: input.token, capturePageMs: input.capturePageMs, hands: Object.freeze(input.hands.map((h, i) => Object.freeze({
      id: h.id, handedness: h.handedness, providerKeypoints: lead ? provider.hands[i].keypoints : h.keypoints, correctedKeypoints: output.hands[i].keypoints,
      rawAdjustedKeypoints: points(rawAdjusted.hands[i].keypoints), correctedAdjustedKeypoints: points((lead ? null : this.constrainedOf(h.id, input.capturePageMs)) ?? correctedAdjusted.hands[i].keypoints),
      provenance: output.hands[i].provenance, jointRotations: (lead ? null : this.constraints?.jointRotations(h.id)) ?? null,
      offKeypoints: ((k) => k ? points(k) : null)(off.find(o => o.id === h.id)?.keypoints),
    }))) });
  }
  /** The joints Constraints made of one hand's capture, or null when it is off or has not seen that capture. */
  private constrainedOf(id: number, capturePageMs: number): Vec3[] | null {
    const c = this.constraints?.constrainedCapture(id);
    return c && c.capturePageMs === capturePageMs ? c.keypoints : null;
  }
  /** Constraints alone: the provider's frame against the joints the layer made of the newest capture. */
  private constraintsComparison(samplePageMs: number) {
    const stage = this.constraints, raw = stage?.raw;
    if (!stage || !raw?.hands.length) return null;
    const captured = raw.hands.map(h => stage.constrainedCapture(h.id));
    const first = captured[0];
    if (captured.some(c => !c) || !first || !this.input.hasCapture(first.capturePageMs, samplePageMs)) return null;
    const rawAdjusted = prepareHandFrame(raw, this.profile);
    const points = (values: readonly Vec3[]) => Object.freeze(values.map(p => Object.freeze([...p] as Vec3)));
    this.offViewerWanted = true;
    const off = this.offViewer?.sample(samplePageMs) ?? [];
    return Object.freeze({ token: first.token, capturePageMs: first.capturePageMs, hands: Object.freeze(raw.hands.map((h, i) => Object.freeze({
      id: h.id, handedness: h.handedness, providerKeypoints: h.keypoints, correctedKeypoints: captured[i]!.keypoints,
      rawAdjustedKeypoints: points(rawAdjusted.hands[i].keypoints), correctedAdjustedKeypoints: points(captured[i]!.keypoints),
      provenance: captured[i]!.provenance, jointRotations: stage.jointRotations(h.id) ?? null,
      offKeypoints: ((k) => k ? points(k) : null)(off.find(o => o.id === h.id)?.keypoints),
    }))) });
  }
  /**
   * Viewer-only: while both layers run, the hands the first one gives at this display moment, so the viewer can draw that
   * layer's own skeleton beside the final one; empty otherwise. With Smoothing first they are the smoothed hands that
   * Constraints then finishes, read after sample() for the same moment. With Constraints first they are its joints of each
   * capture through a separate viewer-only SDK filter, as the correction-Off comparison is.
   */
  layerSample(samplePageMs: number): Hand[] {
    this.layerViewerWanted = !!this.correction && !!this.constraints;
    if (!this.layerViewerWanted) return [];
    if (this.constraintsLead) return this.layerViewer?.sample(samplePageMs) ?? [];
    const smoothed = this.smoothedSample;
    return smoothed?.samplePageMs === samplePageMs ? smoothed.hands : [];
  }
  sample(samplePageMs: number, observe?: HandObservationSink): Hand[] {
    this.spentMs = 0;
    const shown = this.sampleCorrected(samplePageMs, observe), layer = this.constraints;
    this.smoothedSample = this.layerViewerWanted && this.correction && layer && !this.constraintsLead ? { samplePageMs, hands: shown } : null;
    if (!layer || this.constraintsLead || !shown.length) return shown;
    const constrained = layer.constrainSample(shown.map(h => ({ id: h.id, handedness: h.handedness === 'left' ? 0 : h.handedness === 'right' ? 1 : -1, keypoints: h.keypoints })), samplePageMs);
    if (!constrained) return shown;
    return shown.map(h => {
      const keypoints = constrained.get(h.id);
      if (!keypoints) return h;
      const a = keypoints[4], b = keypoints[8];
      return { ...h, keypoints, tip: b, pinchPoint: a.map((v, i) => (v + b[i]) / 2) as Vec3 };
    });
  }
  private sampleCorrected(samplePageMs: number, observe?: HandObservationSink): Hand[] {
    const stage = this.correction, hands = this.input.sample(samplePageMs, stage ? undefined : observe);
    if (!stage?.output || stage.policy !== 'owns-smoothing' || !hands.length) return hands;
    const sampled = stage.sample(samplePageMs, this.leadMs);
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
  reset(now = this.inputNow(), reason: CorrectionReset['reason'] = 'epoch'): void { this.epoch++; if (reason === 'geometry') this.geometry++; this.correction?.reset(reason); this.constraints?.reset(reason); this.onReset?.(); this.generation++; this.resetInput(now); this.capabilities = ALL_CAPABILITIES; }
  close(now = this.inputNow()): void { this.stopRetirement(); this.closed = true; this.correction?.close(); this.correction = null; this.constraints?.close(); this.constraints = null; this.input.finalizer = null; this.reset(now, 'stop'); }
}
