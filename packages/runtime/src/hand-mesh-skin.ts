import type { Vec3 } from './protocol.ts';

/**
 * Per-bone re-anchoring of a held hand mesh. A fit is made from one sampled skeleton and drawn for the next
 * 30-50 ms while the hand keeps moving; moving it as one rigid piece leaves the fingers bent as they were. Here every
 * vertex follows the nearest bones of the skeleton the fit was made from, and each bone follows its own motion to the
 * current skeleton. Weights come only from the mesh vertices and that source skeleton, never from plugin skin data.
 *
 * Segments: 0 is the palm (wrist, MCP bases and every palm bone); then three per finger and thumb, in chain order so a
 * parent always precedes its children.
 */
const FINGER_BASES = [1, 5, 9, 13, 17] as const;
/** [from, to] keypoint pair of each segment; index 0 is the palm and has no pair. */
const SEGMENTS: readonly (readonly [number, number] | null)[] = [null, ...FINGER_BASES.flatMap(b => [[b, b + 1], [b + 1, b + 2], [b + 2, b + 3]] as const)];
export const MESH_SKIN_SEGMENTS = SEGMENTS.length;
const PALM_BONES: readonly (readonly [number, number])[] = [[0, 1], [0, 5], [0, 17], [5, 9], [9, 13], [13, 17], [0, 9], [0, 13]];
/** Keypoint bones that pull a vertex toward each segment (the palm has several). */
const SEGMENT_BONES: readonly (readonly (readonly [number, number])[])[] = SEGMENTS.map(s => s ? [s] : PALM_BONES);
/** Segment whose motion carries each segment's starting joint: the palm for a finger base, else the previous bone of the chain. */
const PARENT = SEGMENTS.map((s, i) => !s || (FINGER_BASES as readonly number[]).includes(s[0]) ? 0 : SEGMENTS.findIndex((p, j) => j < i && p?.[1] === s[0]));
const INFLUENCES = 3;
/** Direction dot above which a bone counts as moving with the palm (about 1.4e-6 rad, far below anything visible). */
const RIGID_DOT = 1e-12;
/** Falloff of a vertex's weight with its distance beyond the nearest segment, in meters. */
const FALLOFF_M = .004;

export interface MeshSkin { influences: Uint8Array; weights: Float32Array }

function distanceToBone(px: number, py: number, pz: number, a: Vec3, b: Vec3): number {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], lengthSq = dx * dx + dy * dy + dz * dz;
  let t = lengthSq > 0 ? ((px - a[0]) * dx + (py - a[1]) * dy + (pz - a[2]) * dz) / lengthSq : 0;
  t = Math.min(1, Math.max(0, t));
  return Math.hypot(px - a[0] - t * dx, py - a[1] - t * dy, pz - a[2] - t * dz);
}

/** Weights of every vertex on its nearest segments of the skeleton the mesh was fitted from. Computed once per fit. */
export function buildMeshSkin(source: readonly Vec3[], positions: Float32Array): MeshSkin {
  const count = Math.floor(positions.length / 3), influences = new Uint8Array(count * INFLUENCES), weights = new Float32Array(count * INFLUENCES);
  const distance = new Float64Array(SEGMENTS.length), order = Array.from({ length: SEGMENTS.length }, (_, i) => i);
  for (let v = 0; v < count; v++) {
    const x = positions[3 * v], y = positions[3 * v + 1], z = positions[3 * v + 2];
    for (let s = 0; s < SEGMENTS.length; s++) {
      let d = Infinity;
      for (const [a, b] of SEGMENT_BONES[s]) d = Math.min(d, distanceToBone(x, y, z, source[a], source[b]));
      distance[s] = d;
    }
    order.sort((p, q) => distance[p] - distance[q]);
    let total = 0;
    for (let k = 0; k < INFLUENCES; k++) { const w = Math.exp(-(distance[order[k]] - distance[order[0]]) / FALLOFF_M); weights[v * INFLUENCES + k] = w; total += w; }
    for (let k = 0; k < INFLUENCES; k++) { influences[v * INFLUENCES + k] = order[k]; weights[v * INFLUENCES + k] /= total; }
  }
  return { influences, weights };
}

type Mat3 = number[]; // row-major 3x3
const mulMat = (a: Mat3, b: Mat3): Mat3 => { const r = Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[3 * i + j] = a[3 * i] * b[j] + a[3 * i + 1] * b[3 + j] + a[3 * i + 2] * b[6 + j]; return r; };
const mulVec = (m: Mat3, v: ArrayLike<number>): Vec3 => [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]];
const transpose = (m: Mat3): Mat3 => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
const IDENTITY: Mat3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];

/** Shortest-arc rotation taking the direction `from` onto `to` (both unit length). */
function swing(from: Vec3, to: Vec3): Mat3 {
  const c = from[0] * to[0] + from[1] * to[1] + from[2] * to[2];
  let ax = from[1] * to[2] - from[2] * to[1], ay = from[2] * to[0] - from[0] * to[2], az = from[0] * to[1] - from[1] * to[0];
  if (c < -1 + 1e-9) { // Opposite directions: any axis perpendicular to `from` is a shortest arc.
    const p: Vec3 = Math.abs(from[0]) < .9 ? [1, 0, 0] : [0, 1, 0];
    ax = from[1] * p[2] - from[2] * p[1]; ay = from[2] * p[0] - from[0] * p[2]; az = from[0] * p[1] - from[1] * p[0];
    const n = Math.hypot(ax, ay, az); ax /= n; ay /= n; az /= n;
    return [2 * ax * ax - 1, 2 * ax * ay, 2 * ax * az, 2 * ay * ax, 2 * ay * ay - 1, 2 * ay * az, 2 * az * ax, 2 * az * ay, 2 * az * az - 1];
  }
  const k = 1 / (1 + c); // Rodrigues' form for a rotation taking one unit vector to another.
  return [c + ax * ax * k, ax * ay * k - az, ax * az * k + ay, ay * ax * k + az, c + ay * ay * k, ay * az * k - ax, az * ax * k - ay, az * ay * k + ax, c + az * az * k];
}
const direction = (a: Vec3, b: Vec3): Vec3 | null => {
  const x = b[0] - a[0], y = b[1] - a[1], z = b[2] - a[2], n = Math.hypot(x, y, z);
  return n > 1e-6 ? [x / n, y / n, z / n] : null;
};

/**
 * The fit's vertices moved onto `current`, expressed in the palm frame `palm` (a column-major source-to-current
 * rigid transform, as `meshMotion` returns). Drawn with `palm` as the mesh matrix they land on the current skeleton,
 * and the palm segment itself stays exactly the rigid palm motion. When no bone moved relative to the palm, `positions`
 * itself comes back.
 */
export function skinHeldMesh(skin: MeshSkin, source: readonly Vec3[], current: readonly Vec3[], palm: ArrayLike<number>, positions: Float32Array): Float32Array {
  const rp: Mat3 = [palm[0], palm[4], palm[8], palm[1], palm[5], palm[9], palm[2], palm[6], palm[10]], tp: Vec3 = [palm[12], palm[13], palm[14]];
  const rpT = transpose(rp);
  const rot: Mat3[] = [IDENTITY], trans: Vec3[] = [[0, 0, 0]]; // Per segment, in the palm frame; the palm is the identity there.
  const worldRot: Mat3[] = [rp], worldTrans: Vec3[] = [tp];
  let rigid = true;
  for (let s = 1; s < SEGMENTS.length; s++) {
    const [a, b] = SEGMENTS[s]!, parent = PARENT[s];
    const was = direction(source[a], source[b]), now = direction(current[a], current[b]);
    const carried = was && mulVec(rp, was);
    if (carried && now && carried[0] * now[0] + carried[1] * now[1] + carried[2] * now[2] < 1 - RIGID_DOT) rigid = false;
    const r = carried && now ? mulMat(swing(carried, now), rp) : rp;
    const anchor = mulVec(worldRot[parent], source[a]), t: Vec3 = [worldTrans[parent][0] + anchor[0], worldTrans[parent][1] + anchor[1], worldTrans[parent][2] + anchor[2]];
    const rotated = mulVec(r, source[a]), tr: Vec3 = [t[0] - rotated[0], t[1] - rotated[1], t[2] - rotated[2]];
    worldRot[s] = r; worldTrans[s] = tr;
    rot[s] = mulMat(rpT, r);
    const local = mulVec(rpT, [tr[0] - tp[0], tr[1] - tp[1], tr[2] - tp[2]]); trans[s] = local;
  }
  if (rigid) return positions; // Every bone within about 1.4 microradians of its palm-carried direction (an exact rigid move, such as a repeated sample): keep the fit's own vertices and normals.
  const out = new Float32Array(positions.length), count = positions.length / 3;
  for (let v = 0; v < count; v++) {
    const x = positions[3 * v], y = positions[3 * v + 1], z = positions[3 * v + 2];
    let ox = 0, oy = 0, oz = 0;
    for (let k = 0; k < INFLUENCES; k++) {
      const w = skin.weights[v * INFLUENCES + k], s = skin.influences[v * INFLUENCES + k], m = rot[s], t = trans[s];
      ox += w * (m[0] * x + m[1] * y + m[2] * z + t[0]); oy += w * (m[3] * x + m[4] * y + m[5] * z + t[1]); oz += w * (m[6] * x + m[7] * y + m[8] * z + t[2]);
    }
    out[3 * v] = ox; out[3 * v + 1] = oy; out[3 * v + 2] = oz;
  }
  return out;
}
