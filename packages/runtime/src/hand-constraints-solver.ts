/**
 * Constraints solver: each finger is a chain of limited rotations hung on the palm. The palm frame comes from the wrist
 * and the index, middle and pinky knuckles; a finger's frame is the palm frame turned by that finger's own knuckle
 * angles, never built from its bent bones, so every hinge axis stays where the anatomy puts it. A joint is two
 * rotations (flex, then sideways) at the knuckle and at each hinge, which is exactly enough to describe any bone
 * direction, so the measured pose is the starting point and damped least squares only trades the joint limits, the
 * hinge, the DIP coupling and the fingertip hold against each other (a few iterations, a 6x6 solve per chain).
 * Plain typed arrays, with small per-call objects (ranges, penalties) left to the allocator: the measured cost is 0.017 to 0.025 ms per hand. Lengths are those of the incoming joints, so scale never matters.
 */
import type { ConstraintsSettings } from './hand-constraints-settings.ts';
import type { CorrectionQuaternion } from './hand-correction.ts';

type V = Float64Array;
const DEG = Math.PI / 180;
const ITERATIONS = 3;
/** Position residual weights of the middle and end joint; the fingertip weight is derived from Fingertip hold. */
const W_JOINT = 1;
/** Penalty stiffness, in position-residual units per radian times bone length. */
const LIMIT_STIFFNESS = 40, HINGE_STIFFNESS = 15, COUPLING_STIFFNESS = 5;
/** Levenberg damping, as a fraction of the finger's mean bone length. */
const DAMPING = .05;
const MAX_STEP = .5;
/** How far past a soft limit the hard stop lets a joint end up, in radians. */
const HARD_MARGIN = 8 * DEG;
/** Soft limits in degrees: [low, high]. The thumb's knuckle and end joint use gentler ranges, its CMC is free. */
const FINGER_MCP_FLEX = [-30, 90], FINGER_PIP = [-5, 110], FINGER_DIP = [-10, 90], THUMB_MCP = [-15, 70], THUMB_IP = [-15, 90];
/**
 * The thumb's rest direction (T) and hinge axis (H) in palm coordinates (across, along, palm normal): the medians of
 * the first thumb bone's direction and of the axis the thumb bends about over a recorded rig session of a right hand
 * (bend over 30 degrees). The palm frame's mirror for a left hand carries them over, so this one turn of the palm
 * frame is the thumb's fixed opposition.
 */
const THUMB_T = [.286, .7936, .5253], THUMB_H = [.1155, -.6277, .7452];

const vec = (): V => new Float64Array(3);
const cross = (o: V, a: V, b: V) => { const x = a[1] * b[2] - a[2] * b[1], y = a[2] * b[0] - a[0] * b[2], z = a[0] * b[1] - a[1] * b[0]; o[0] = x; o[1] = y; o[2] = z; };
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const comb = (o: V, a: V, ca: number, b: V, cb: number) => { o[0] = a[0] * ca + b[0] * cb; o[1] = a[1] * ca + b[1] * cb; o[2] = a[2] * ca + b[2] * cb; };
const sub = (o: V, a: V, b: V) => { o[0] = a[0] - b[0]; o[1] = a[1] - b[1]; o[2] = a[2] - b[2]; };
const length = (a: V) => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: V): boolean => { const n = length(a); if (n < 1e-9) return false; a[0] /= n; a[1] /= n; a[2] /= n; return true; };
const clamp = (v: number, lo: number, hi: number) => v < lo ? lo : v > hi ? hi : v;

/** One finger or thumb: base joint, frame, three bones. Fields below the inputs are the forward kinematics' results. */
class Chain {
  readonly base = vec(); readonly m = vec(); readonly nm = vec(); readonly am = vec();
  readonly target = [vec(), vec(), vec()];
  readonly len = new Float64Array(3);
  readonly q = new Float64Array(6);
  readonly q0 = new Float64Array(6);
  readonly point = [vec(), vec(), vec()];
  readonly u = [vec(), vec(), vec()];
  /** Hinge axis of each bone (the x axis of the joint rotation). */
  readonly hinge = [vec(), vec(), vec()];
  readonly axis = [vec(), vec(), vec(), vec(), vec(), vec()];
  private readonly d = vec(); private readonly n = vec(); private readonly u2p = vec(); private readonly u3p = vec(); private readonly t = vec(); private readonly a = vec();

  /** Angles of the measured bones in this chain's frame. False when a bone has no direction. */
  measure(): boolean {
    const { base, target, len, q, u, hinge, d, n, u2p, a, t, m, nm, am } = this;
    sub(t, target[0], base); len[0] = length(t); if (!normalize(t)) return false;
    u[0].set(t);
    q[0] = Math.atan2(dot(t, nm), dot(t, m)); q[1] = Math.asin(clamp(dot(t, am), -1, 1));
    const cf = Math.cos(q[0]), sf = Math.sin(q[0]), cab = Math.cos(q[1]), sab = Math.sin(q[1]);
    comb(d, m, cf, nm, sf);
    comb(hinge[0], am, cab, d, -sab);
    cross(n, hinge[0], u[0]);
    sub(t, target[1], target[0]); len[1] = length(t); if (!normalize(t)) return false;
    u[1].set(t);
    q[3] = Math.asin(clamp(dot(t, hinge[0]), -1, 1)); q[2] = Math.atan2(dot(t, n), dot(t, u[0]));
    const cpf = Math.cos(q[2]), spf = Math.sin(q[2]), cps = Math.cos(q[3]), sps = Math.sin(q[3]);
    comb(u2p, u[0], cpf, n, spf);
    comb(hinge[1], hinge[0], cps, u2p, -sps);
    cross(a, hinge[1], u[1]);
    sub(t, target[2], target[1]); len[2] = length(t); if (!normalize(t)) return false;
    q[5] = Math.asin(clamp(dot(t, hinge[1]), -1, 1)); q[4] = Math.atan2(dot(t, a), dot(t, u[1]));
    this.q0.set(q);
    return true;
  }

  /** Joint positions, bone directions, hinge axes and rotation axes for the angles in `q`. */
  forward(): void {
    const { base, len, q, point, u, hinge, axis, d, n, u2p, u3p, m, nm, am } = this;
    const cf = Math.cos(q[0]), sf = Math.sin(q[0]), cab = Math.cos(q[1]), sab = Math.sin(q[1]);
    const cpf = Math.cos(q[2]), spf = Math.sin(q[2]), cps = Math.cos(q[3]), sps = Math.sin(q[3]);
    const cdf = Math.cos(q[4]), sdf = Math.sin(q[4]), cds = Math.cos(q[5]), sds = Math.sin(q[5]);
    comb(d, m, cf, nm, sf);
    axis[0].set(am);
    cross(axis[1], d, am);
    comb(u[0], d, cab, am, sab);
    comb(hinge[0], am, cab, d, -sab);
    cross(n, hinge[0], u[0]);
    axis[2].set(hinge[0]);
    comb(u2p, u[0], cpf, n, spf);
    cross(axis[3], u2p, hinge[0]);
    comb(u[1], u2p, cps, hinge[0], sps);
    comb(hinge[1], hinge[0], cps, u2p, -sps);
    cross(n, hinge[1], u[1]);
    axis[4].set(hinge[1]);
    comb(u3p, u[1], cdf, n, sdf);
    cross(axis[5], u3p, hinge[1]);
    comb(u[2], u3p, cds, hinge[1], sds);
    comb(hinge[2], hinge[1], cds, u3p, -sds);
    comb(point[0], base, 1, u[0], len[0]);
    comb(point[1], point[0], 1, u[1], len[1]);
    comb(point[2], point[1], 1, u[2], len[2]);
  }
}

const N = new Float64Array(36), G = new Float64Array(6), ROW = new Float64Array(6), STEP = new Float64Array(6), L = new Float64Array(36);
/** Solves (N) x = b for a symmetric positive definite 6x6 matrix by Cholesky; false when it is not. */
function solve6(b: Float64Array, out: Float64Array): boolean {
  for (let i = 0; i < 6; i++) for (let j = 0; j <= i; j++) {
    let s = N[i * 6 + j];
    for (let k = 0; k < j; k++) s -= L[i * 6 + k] * L[j * 6 + k];
    if (i === j) { if (s <= 1e-18) return false; L[i * 6 + i] = Math.sqrt(s); } else L[i * 6 + j] = s / L[j * 6 + j];
  }
  for (let i = 0; i < 6; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= L[i * 6 + k] * out[k]; out[i] = s / L[i * 6 + i]; }
  for (let i = 5; i >= 0; i--) { let s = out[i]; for (let k = i + 1; k < 6; k++) s -= L[k * 6 + i] * out[k]; out[i] = s / L[i * 6 + i]; }
  return true;
}
const addRow = (r: number) => {
  for (let i = 0; i < 6; i++) { if (ROW[i] === 0) continue; G[i] += ROW[i] * r; for (let j = 0; j < 6; j++) N[i * 6 + j] += ROW[i] * ROW[j]; }
};
const crossRows = [vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec(), vec()];
const diff = vec(), RELATIVE = vec();
/** Which chain point (0..2) each of the six rotations moves, and the origin it turns about: base for 0-1, point 0 for 2-3, point 1 for 4-5. */
const ROTATION_MOVES = [0, 0, 1, 1, 2, 2];

interface ChainPenalties {
  /** Soft limit ranges in radians for the knuckle flex, middle and end flexes; null where unlimited. */
  mcp: readonly number[] | null; pip: readonly number[] | null; dip: readonly number[] | null;
  /** Largest knuckle spread, 0 for none. */
  spread: number;
  coupling: number;
  hinge: number;
  tipWeight: number;
}
const range = (deg: readonly number[]) => [deg[0] * DEG, deg[1] * DEG];

/** Penalties are added as extra rows of the least squares problem, scaled by the chain's size so they hold at any hand scale. */
function iterate(chain: Chain, p: ChainPenalties, scale: number, sideTarget: readonly number[]): void {
  const { q, base, point, target, axis } = chain;
  for (let it = 0; it < ITERATIONS; it++) {
    chain.forward();
    N.fill(0); G.fill(0);
    for (let k = 0; k < 3; k++) {
      const w = k === 2 ? p.tipWeight : W_JOINT;
      sub(diff, point[k], target[k]);
      for (let i = 0; i < 6; i++) {
        if (ROTATION_MOVES[i] > k) continue;
        const origin = i < 2 ? base : i < 4 ? point[0] : point[1];
        sub(RELATIVE, point[k], origin); cross(crossRows[i * 3 + k], axis[i], RELATIVE);
      }
      for (let d = 0; d < 3; d++) {
        for (let i = 0; i < 6; i++) ROW[i] = ROTATION_MOVES[i] > k ? 0 : w * crossRows[i * 3 + k][d];
        addRow(w * diff[d]);
      }
    }
    const penalty = (col: number, stiffness: number, residual: number, col2 = -1, slope2 = 0) => {
      ROW.fill(0); ROW[col] = stiffness * scale; if (col2 >= 0) ROW[col2] = slope2 * stiffness * scale;
      addRow(stiffness * scale * residual);
    };
    if (p.mcp) { const lo = p.mcp[0] - q[0], hi = q[0] - p.mcp[1]; if (lo > 0) penalty(0, LIMIT_STIFFNESS, -lo); else if (hi > 0) penalty(0, LIMIT_STIFFNESS, hi); }
    if (p.spread > 0) {
      // The spread limit halves as the knuckle bends from 0 to 90 degrees.
      const bend = clamp(q[0] / (Math.PI / 2), 0, 1), limit = p.spread * (1 - .5 * bend), excess = Math.abs(q[1]) - limit, sign = q[1] < 0 ? -1 : 1;
      if (excess > 0) {
        ROW.fill(0); ROW[1] = sign * LIMIT_STIFFNESS * scale;
        if (q[0] > 0 && q[0] < Math.PI / 2) ROW[0] = LIMIT_STIFFNESS * scale * p.spread * .5 / (Math.PI / 2);
        addRow(LIMIT_STIFFNESS * scale * excess);
      }
    }
    if (p.pip) { const lo = p.pip[0] - q[2], hi = q[2] - p.pip[1]; if (lo > 0) penalty(2, LIMIT_STIFFNESS, -lo); else if (hi > 0) penalty(2, LIMIT_STIFFNESS, hi); }
    if (p.dip) { const lo = p.dip[0] - q[4], hi = q[4] - p.dip[1]; if (lo > 0) penalty(4, LIMIT_STIFFNESS, -lo); else if (hi > 0) penalty(4, LIMIT_STIFFNESS, hi); }
    if (p.coupling > 0) penalty(4, p.coupling, q[4] - 2 / 3 * q[2], 2, -2 / 3);
    if (p.hinge > 0) { penalty(3, HINGE_STIFFNESS * p.hinge, q[3] - sideTarget[0]); penalty(5, HINGE_STIFFNESS * p.hinge, q[5] - sideTarget[1]); }
    const damping = DAMPING * scale; for (let i = 0; i < 6; i++) N[i * 7] += damping * damping;
    if (!solve6(G, STEP)) break;
    let largest = 0;
    for (let i = 0; i < 6; i++) { const s = clamp(-STEP[i], -MAX_STEP, MAX_STEP); q[i] += s; largest = Math.max(largest, Math.abs(s)); }
    if (largest < 1e-4) break;
  }
  // The soft limits can leave a small overshoot when the fingertip hold wins; the hard stop keeps it bounded.
  if (p.mcp) q[0] = clamp(q[0], p.mcp[0] - HARD_MARGIN, p.mcp[1] + HARD_MARGIN);
  if (p.spread > 0) { const hold = p.spread * (1 - .5 * clamp(q[0] / (Math.PI / 2), 0, 1)) + HARD_MARGIN; q[1] = clamp(q[1], -hold, hold); }
  if (p.pip) q[2] = clamp(q[2], p.pip[0] - HARD_MARGIN, p.pip[1] + HARD_MARGIN);
  if (p.dip) q[4] = clamp(q[4], p.dip[0] - HARD_MARGIN, p.dip[1] + HARD_MARGIN);
  chain.forward();
}

/** Result of solving a hand: which joints were rebuilt, and the new positions and rotations. */
export interface ConstrainedHand {
  /** 21 x 3 positions; only joints flagged in `solved` differ from the input. */
  readonly positions: Float64Array;
  /** 21 x 4 quaternions (x, y, z, w) in the keypoints' space: x is the joint's hinge axis, y its bone direction. */
  readonly rotations: Float64Array;
  readonly solved: Uint8Array;
  thumbRestFrame?: CorrectionQuaternion;
}
const FINGER_BASES = [5, 9, 13, 17] as const;
const basisQuaternion = (o: Float64Array, at: number, x: V, y: V, z: V) => {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2];
  const tr = m00 + m11 + m22;
  let qx: number, qy: number, qz: number, qw: number;
  if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; qw = s / 4; qx = (m21 - m12) / s; qy = (m02 - m20) / s; qz = (m10 - m01) / s; }
  else if (m00 > m11 && m00 > m22) { const s = Math.sqrt(1 + m00 - m11 - m22) * 2; qw = (m21 - m12) / s; qx = s / 4; qy = (m01 + m10) / s; qz = (m02 + m20) / s; }
  else if (m11 > m22) { const s = Math.sqrt(1 + m11 - m00 - m22) * 2; qw = (m02 - m20) / s; qx = (m01 + m10) / s; qy = s / 4; qz = (m12 + m21) / s; }
  else { const s = Math.sqrt(1 + m22 - m00 - m11) * 2; qw = (m10 - m01) / s; qx = (m02 + m20) / s; qy = (m12 + m21) / s; qz = s / 4; }
  const n = Math.hypot(qx, qy, qz, qw) || 1;
  o[at] = qx / n; o[at + 1] = qy / n; o[at + 2] = qz / n; o[at + 3] = qw / n;
};

export class HandConstraintSolver {
  private readonly result: ConstrainedHand = { positions: new Float64Array(63), rotations: new Float64Array(84), solved: new Uint8Array(21) };
  private readonly finger = new Chain(); private readonly thumb = new Chain();
  private readonly x = vec(); private readonly y = vec(); private readonly n = vec(); private readonly z = vec();
  private readonly w = vec(); private readonly tmp = vec(); private readonly tmp2 = vec();
  private readonly point = vec(); private readonly point2 = vec();
  private readonly thumbRestRotation = new Float64Array(4);

  private load(v: V, p: readonly number[]) { v[0] = p[0]; v[1] = p[1]; v[2] = p[2]; }
  private store(joint: number, v: V) { this.result.positions[joint * 3] = v[0]; this.result.positions[joint * 3 + 1] = v[1]; this.result.positions[joint * 3 + 2] = v[2]; }
  private rotation(joint: number, hinge: V, bone: V) { cross(this.z, hinge, bone); basisQuaternion(this.result.rotations, joint * 4, hinge, bone, this.z); }

  /**
   * Constrains one hand. `supported[j]` says joint j was measured; a finger with an unmeasured joint keeps its
   * measured pose, and a hand without a measured palm is returned unchanged (null). The returned arrays are reused
   * by the next call.
   */
  solve(k: readonly (readonly number[])[], right: boolean, supported: ArrayLike<boolean | number>, s: ConstraintsSettings): ConstrainedHand | null {
    const { x, y, n, w, tmp, tmp2, result, finger, thumb } = this;
    result.thumbRestFrame = undefined;
    if (!supported[0] || !supported[5] || !supported[9] || !supported[17]) return null;
    for (let j = 0; j < 21; j++) { this.load(tmp, k[j]); this.store(j, tmp); }
    result.solved.fill(0);
    // Palm frame: along = wrist to middle knuckle, across = index to pinky knuckle made perpendicular, normal toward the fingers' bend.
    sub(y, this.loadTo(this.point, k[9]), this.loadTo(this.point2, k[0])); if (!normalize(y)) return null;
    sub(x, this.loadTo(this.point, k[5]), this.loadTo(this.point2, k[17]));
    comb(x, x, 1, y, -dot(x, y)); if (!normalize(x)) return null;
    cross(n, x, y); if (!right) { n[0] = -n[0]; n[1] = -n[1]; n[2] = -n[2]; }
    // A left hand's finger hinges come from the negated normal, so its palm frame turns X around too: (-x, y, n). Both hands
    // then agree with a straight finger's frame, which is the palm frame.
    if (right) { cross(this.z, x, y); basisQuaternion(result.rotations, 0, x, y, this.z); }
    else { this.tmp2[0] = -x[0]; this.tmp2[1] = -x[1]; this.tmp2[2] = -x[2]; basisQuaternion(result.rotations, 0, this.tmp2, y, n); }
    for (let j = 1; j < 21; j++) result.rotations.copyWithin(j * 4, 0, 4);
    const hold = clamp(s.fingertipHold, 0, 1), tipWeight = .5 + 9.5 * hold;
    const penalties: ChainPenalties = {
      mcp: s.jointLimits ? range(FINGER_MCP_FLEX) : null, pip: s.jointLimits ? range(FINGER_PIP) : null, dip: s.jointLimits ? range(FINGER_DIP) : null,
      spread: s.jointLimits ? s.spreadLimit * DEG : 0,
      coupling: s.dipFollowsPip > 0 ? COUPLING_STIFFNESS * Math.sqrt(s.dipFollowsPip / (1.02 - s.dipFollowsPip)) : 0,
      hinge: clamp(s.fingerHinge, 0, 1), tipWeight };
    const wrist = this.loadTo(this.point2, k[0]);
    for (const b of FINGER_BASES) {
      if (!supported[b + 1] || !supported[b + 2] || !supported[b + 3]) continue;
      this.load(finger.base, k[b]);
      sub(w, finger.base, wrist); if (!normalize(w)) continue;
      finger.m.set(w);
      comb(finger.nm, n, 1, w, -dot(n, w)); if (!normalize(finger.nm)) continue;
      cross(finger.am, finger.m, finger.nm);
      for (let i = 0; i < 3; i++) this.load(finger.target[i], k[b + 1 + i]);
      this.run(finger, penalties, b);
    }
    if (s.thumbHinges && supported[1] && supported[2] && supported[3] && supported[4]) {
      const sign = right ? 1 : -1;
      this.palmToWorld(thumb.m, THUMB_T, 1); normalize(thumb.m);
      this.palmToWorld(thumb.am, THUMB_H, sign);
      comb(thumb.am, thumb.am, 1, thumb.m, -dot(thumb.am, thumb.m));
      if (normalize(thumb.am)) {
        cross(thumb.nm, thumb.am, thumb.m);
        this.load(thumb.base, k[1]);
        for (let i = 0; i < 3; i++) this.load(thumb.target[i], k[2 + i]);
        this.run(thumb, { ...penalties, mcp: null, pip: s.jointLimits ? range(THUMB_MCP) : null, dip: s.jointLimits ? range(THUMB_IP) : null, spread: 0, coupling: 0 }, 1);
        if (result.solved[2]) {
          // Express the existing neutral basis in the same wrist frame the receiver gets: (sign * x, y, n).
          const toWrist = (out: V, axis: V) => { out[0] = sign * dot(x, axis); out[1] = dot(y, axis); out[2] = dot(n, axis); };
          toWrist(w, thumb.am); toWrist(tmp, thumb.m); toWrist(tmp2, thumb.nm);
          const q = this.thumbRestRotation;
          basisQuaternion(q, 0, w, tmp, tmp2);
          result.thumbRestFrame = [q[0], q[1], q[2], q[3]];
        }
      }
    }
    return result;
  }
  private loadTo(v: V, p: readonly number[]): V { this.load(v, p); return v; }
  /** A vector given in palm coordinates (across, along, normal), times `sign`, in the keypoints' space. */
  private palmToWorld(o: V, c: readonly number[], sign: number) {
    const { x, y, n } = this;
    for (let a = 0; a < 3; a++) o[a] = sign * (c[0] * x[a] + c[1] * y[a] + c[2] * n[a]);
  }
  /** For the thumb chain the second flex is its knuckle (limits in `pip`) and the third its end joint (limits in `dip`). */
  private run(chain: Chain, p: ChainPenalties, base: number) {
    const { result } = this;
    if (!chain.measure()) return;
    const scale = (chain.len[0] + chain.len[1] + chain.len[2]) / 3;
    const side = [(1 - p.hinge) * chain.q0[3], (1 - p.hinge) * chain.q0[5]];
    iterate(chain, p, scale, side);
    if (!chain.q.every(Number.isFinite)) return;
    for (let i = 0; i < 3; i++) { this.store(base + 1 + i, chain.point[i]); result.solved[base + 1 + i] = 1; }
    for (let i = 0; i < 3; i++) this.rotation(base + i, chain.hinge[i], chain.u[i]);
    result.rotations.copyWithin((base + 3) * 4, (base + 2) * 4, (base + 2) * 4 + 4);
  }
}
