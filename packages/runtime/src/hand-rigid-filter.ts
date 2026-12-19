// Default HandInput filter that keeps the skeleton's shape: the palm is filtered and predicted as one rigid frame
// (origin and rotation) and every joint relative to that frame is filtered and predicted on its own. Filtering or
// predicting each world coordinate separately moves joints that sit at different distances from the wrist by
// different amounts, so the skeleton changed shape from frame to frame about twice as much as the tracked hand.
import type { OneEuroParams } from './one-euro.ts';
import { conjugate, fromRotationVector, normalizeQ, product, rotate, rotationVector, type Point, type Quaternion } from './hand-refiner-math.ts';
import { NUM_KEYPOINTS, type Vec3 } from './protocol.ts';

/** Wrist, index, middle, ring and pinky knuckles: the points that define the palm frame. */
const PALM_FRAME_JOINTS = [0, 5, 9, 13, 17] as const;
/**
 * Finger offsets relative to the palm are noisy at 60 Hz, and predicting them at full strength turns a tracking jump
 * into a bent finger: on the rig recording that alone brought the skeleton's shape change back to what the old
 * per-coordinate predictor gave. At 0.6 the fingertip still lags about as little as before.
 */
const FINGER_PREDICTION = 0.6;
/**
 * The whole hand's speed is the mean over its joints, below the fingertip speed the per-coordinate filter opened its
 * cutoff with, so beta is doubled to open it as far at speed. The factor was tuned on the rig recording; at rest, tracking noise
 * still opens the cutoff a little, and still jitter stays below the raw stream's (hand-signal.test.ts).
 */
const HAND_BETA_GAIN = 2;

interface Frame { world: Vec3[]; origin: Vec3; rotation: Quaternion; local: Vec3[] }
interface Rates { origin: Vec3; rotation: Vec3; local: Vec3[] }

const zero3 = (): Vec3 => [0, 0, 0];
const zeroRates = (): Rates => ({ origin: zero3(), rotation: zero3(), local: Array.from({ length: NUM_KEYPOINTS }, zero3) });
const alpha = (cutoffHz: number, dt: number) => 1 / (1 + 1 / (2 * Math.PI * cutoffHz * dt));
const metres = (v: readonly number[]) => Math.hypot(v[0], v[1], v[2]);
const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (v: Point): Point | null => { const n = metres(v); return n > 1e-9 ? [v[0] / n, v[1] / n, v[2] / n] : null; };

/** Rotation that maps the x, y and z axes onto the given unit vectors. */
function rotationFromAxes(x: Point, y: Point, z: Point): Quaternion {
  const trace = x[0] + y[1] + z[2];
  let q: Quaternion;
  if (trace > 0) { const s = 2 * Math.sqrt(1 + trace); q = [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4]; }
  else if (x[0] > y[1] && x[0] > z[2]) { const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]); q = [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s]; }
  else if (y[1] > z[2]) { const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]); q = [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s]; }
  else { const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]); q = [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s]; }
  return normalizeQ(q);
}

export class RigidHandFilter {
  private frame: Frame | null = null;
  private lastMs = 0;
  private state: Frame | null = null;
  /** low-passed velocity of each joint at the One Euro derivative cutoff, m/s */
  private readonly jointSpeed: Vec3[] = Array.from({ length: NUM_KEYPOINTS }, zero3);
  /** low-passed frame-to-frame rates, and the gated rates prediction uses */
  private windowRates = zeroRates();
  private rates = zeroRates();
  /** low-passed speed of each joint in the world, m/s */
  private readonly worldRate: Vec3[] = Array.from({ length: NUM_KEYPOINTS }, zero3);

  private readonly params: OneEuroParams | false;
  private readonly velocityCutoffHz: number;
  private readonly minSpeed: number;

  constructor(params: OneEuroParams | false, velocityCutoffHz: number, minSpeed: number) {
    this.params = params; this.velocityCutoffHz = velocityCutoffHz; this.minSpeed = minSpeed;
  }

  /**
   * Takes one capture. Returns whether the prediction rates were updated (false at the first capture and after a gap
   * over 100 ms) and the filtered joints, or null when `smooth` is false.
   */
  push(raw: readonly Vec3[], nowMs: number, options: { rates: boolean; smooth: boolean }): { ratesUpdated: boolean; smoothed: Vec3[] | null } {
    const previous = this.frame;
    const frame = this.frameOf(raw, previous?.rotation ?? null);
    const dt = (nowMs - this.lastMs) / 1000;
    let ratesUpdated = false;
    if (options.rates) {
      if (!previous || dt > 0.1 || dt <= 0) { this.windowRates = zeroRates(); this.rates = zeroRates(); this.worldRate.forEach(v => v.fill(0)); }
      else { this.updateRates(previous, frame, dt); ratesUpdated = true; }
    }
    let smoothed: Vec3[] | null = null;
    if (options.smooth && this.params) smoothed = this.smooth(frame, previous === null, nowMs, dt);
    this.frame = frame;
    this.lastMs = nowMs;
    return { ratesUpdated, smoothed };
  }

  /** Whether the prediction rates are non-zero now. */
  get predicting(): boolean { return this.windowRates.origin.some(Boolean) || this.windowRates.rotation.some(Boolean) || this.windowRates.local.some(v => v.some(Boolean)); }

  /** How far each joint moves when its capture is shown `leadS` seconds later: the palm and the finger offsets move on their own rates. */
  offsets(leadS: number): Vec3[] {
    const f = this.frame;
    if (!f) return [];
    const spin = fromRotationVector(this.rates.rotation.map(w => w * leadS) as unknown as Point);
    const rotation = product(spin, f.rotation);
    const origin = f.origin.map((v, a) => v + this.rates.origin[a] * leadS);
    return f.local.map((l, j) => {
      const now = rotate(f.rotation, l);
      const moved = rotate(rotation, l.map((v, a) => v + this.rates.local[j][a] * leadS) as unknown as Point);
      const d: Vec3 = [origin[0] + moved[0] - f.origin[0] - now[0], origin[1] + moved[1] - f.origin[1] - now[1], origin[2] + moved[2] - f.origin[2] - now[2]];
      // Fade prediction in with the joint's own speed in the world: tracking noise alone must not move a still joint, and a fingertip held still while the palm moves stays still.
      const gain = this.minSpeed > 0 ? Math.min(1, Math.max(0, metres(this.worldRate[j]) / this.minSpeed - 1)) : 1;
      return [d[0] * gain, d[1] * gain, d[2] * gain] as Vec3;
    });
  }

  private frameOf(raw: readonly Vec3[], previous: Quaternion | null): Frame {
    const origin: Vec3 = [0, 0, 0];
    for (const j of PALM_FRAME_JOINTS) for (let a = 0; a < 3; a++) origin[a] += raw[j][a] / PALM_FRAME_JOINTS.length;
    // Directions from several joints each: the noise of one joint then turns the frame by less.
    const knuckles = [5, 9, 13, 17].map(j => raw[j]);
    const along = unit([0, 1, 2].map(a => knuckles.reduce((sum, p) => sum + p[a], 0) / 4 - raw[0][a]) as unknown as Point);
    const across = [0, 1, 2].map(a => raw[17][a] + raw[13][a] - raw[5][a] - raw[9][a]) as unknown as Point;
    const normal = along && unit(cross(across, along));
    // A palm that cannot define a frame (collapsed points) keeps the last rotation, so the joints still follow the palm origin.
    const rotation = along && normal ? rotationFromAxes(cross(along, normal), along, normal) : previous ?? ([0, 0, 0, 1] as Quaternion);
    const inverse = conjugate(rotation);
    return { world: raw.map(p => [p[0], p[1], p[2]] as Vec3), origin, rotation, local: raw.map(p => rotate(inverse, [p[0] - origin[0], p[1] - origin[1], p[2] - origin[2]]) as unknown as Vec3) };
  }

  private updateRates(previous: Frame, frame: Frame, dt: number): void {
    const a = alpha(this.velocityCutoffHz, dt);
    // A rate is the newest frame-to-frame rate, never larger than its low-passed value and zero when they disagree in sign.
    const gate = (now: Vec3, filtered: Vec3): Vec3 => {
      for (let i = 0; i < 3; i++) filtered[i] += a * (now[i] - filtered[i]);
      return [0, 1, 2].map(i => Math.sign(now[i]) !== Math.sign(filtered[i]) ? 0 : Math.sign(filtered[i]) * Math.min(Math.abs(now[i]), Math.abs(filtered[i]))) as Vec3;
    };
    for (let j = 0; j < NUM_KEYPOINTS; j++) for (let i = 0; i < 3; i++) this.worldRate[j][i] += a * ((frame.world[j][i] - previous.world[j][i]) / dt - this.worldRate[j][i]);
    const turn = rotationVector(product(frame.rotation, conjugate(previous.rotation)));
    this.rates.origin = gate(frame.origin.map((v, i) => (v - previous.origin[i]) / dt) as Vec3, this.windowRates.origin);
    this.rates.rotation = gate(turn.map(v => v / dt) as unknown as Vec3, this.windowRates.rotation);
    this.rates.local = frame.local.map((l, j) => gate(l.map((v, i) => (v - previous.local[j][i]) / dt) as Vec3, this.windowRates.local[j]).map(v => v * FINGER_PREDICTION) as Vec3);
  }

  private smooth(frame: Frame, first: boolean, nowMs: number, dt: number): Vec3[] {
    const params = this.params as OneEuroParams;
    const step = Math.max(dt, 1e-4);
    if (first || !this.state) { this.state = { ...frame }; return frame.world; }
    // One Euro with one cutoff for the whole hand: palm and fingers trail by the same time, so a fingertip held still while the palm moves stays still.
    const previous = this.frame!;
    let speed = 0;
    for (let j = 0; j < NUM_KEYPOINTS; j++) {
      const v = this.jointSpeed[j];
      for (let i = 0; i < 3; i++) v[i] += alpha(params.dCutoff, step) * ((frame.world[j][i] - previous.world[j][i]) / step - v[i]);
      speed += metres(v);
    }
    const cutoff = params.minCutoff + params.beta * HAND_BETA_GAIN * (speed / NUM_KEYPOINTS);
    const k = alpha(cutoff, step), st = this.state;
    st.origin = st.origin.map((v, a) => v + k * (frame.origin[a] - v)) as Vec3;
    const turn = rotationVector(product(frame.rotation, conjugate(st.rotation)));
    st.rotation = normalizeQ(product(fromRotationVector(turn.map(v => v * k) as unknown as Point), st.rotation));
    st.local = st.local.map((l, j) => l.map((v, a) => v + k * (frame.local[j][a] - v)) as Vec3);
    return st.local.map(l => {
      const world = rotate(st.rotation, l as unknown as Point);
      return [st.origin[0] + world[0], st.origin[1] + world[1], st.origin[2] + world[2]] as Vec3;
    });
  }
}
