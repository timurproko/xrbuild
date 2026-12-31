// The Hands viewer's drawing: a take's frame table (every recorded frame, joints as float32) turned into a pose at any time and
// drawn on a canvas. Nothing here touches React, so a frame costs one pass over the joints.

export const JOINT_FLOATS = 63;
/** What the Recorder's skeleton route answers: the two arrays as base64 of their little-endian bytes. */
export interface TableAnswer { durationMs: number; bones: number[][]; slots: string[]; count: number; times: string; joints: string }
/** `joints` holds, per frame and hand slot, 21 joints of x, y, z in panel metres (x right, y up); NaN is an invalid joint or an absent hand. */
export interface FrameTable { durationMs: number; bones: number[][]; slots: string[]; count: number; times: Float64Array; joints: Float32Array }

function bytes(base64: string): Uint8Array {
  const text = atob(base64), out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out;
}
export function decodeTable(answer: TableAnswer): FrameTable {
  const times = new Float64Array(bytes(answer.times).buffer), joints = new Float32Array(bytes(answer.joints).buffer);
  if (times.length !== answer.count || joints.length !== answer.count * answer.slots.length * JOINT_FLOATS) throw new Error('The take\'s frames are incomplete');
  return { durationMs: answer.durationMs, bones: answer.bones, slots: answer.slots, count: answer.count, times, joints };
}

export interface Framing { x0: number; y0: number; size: number }
const BOUND_SAMPLES = 60000;
/**
 * The box of panel metres the whole take is drawn in, fixed for the take so the hand moves inside a still frame. It spans
 * all but the most extreme 0.2% of joint positions on each side, so one tracker glitch does not shrink every other pose.
 */
export function framingOf(table: FrameTable): Framing | null {
  const stride = Math.max(1, Math.ceil(table.joints.length / 3 / BOUND_SAMPLES)), xs: number[] = [], ys: number[] = [];
  for (let at = 0; at < table.joints.length; at += 3 * stride) { const x = table.joints[at], y = table.joints[at + 1]; if (x === x && y === y) { xs.push(x); ys.push(y); } }
  if (!xs.length) return null;
  const span = (values: number[]) => { const sorted = Float32Array.from(values).sort(), cut = Math.floor(sorted.length * 0.002); return [sorted[cut], sorted[sorted.length - 1 - cut]]; };
  const [xa, xb] = span(xs), [ya, yb] = span(ys), size = Math.max(xb - xa, yb - ya, 0.05), pad = size * 0.12;
  return { x0: (xa + xb) / 2 - size / 2 - pad, y0: (ya + yb) / 2 - size / 2 - pad, size: size + pad * 2 };
}

/** The index of the last frame at or before `ms` (0 before the first), starting the search at `hint` since playback moves forward. */
export function frameIndexAt(times: Float64Array, ms: number, hint = 0): number {
  const last = times.length - 1;
  if (last <= 0 || ms <= times[0]) return 0;
  if (ms >= times[last]) return last;
  if (hint < last && times[hint] <= ms && ms < times[hint + 1]) return hint;
  if (hint + 1 < last && times[hint + 1] <= ms && ms < times[hint + 2]) return hint + 1;
  let low = 0, high = last;
  while (low < high) { const middle = (low + high + 1) >> 1; if (times[middle] <= ms) low = middle; else high = middle - 1; }
  return low;
}

/**
 * Writes the pose at `ms` into `out` (slots × 63 floats), blending the two recorded frames around it by their share of the
 * gap. A joint known in only one of them stays as it is until the middle of the gap, then goes or arrives, so a hand never
 * stretches towards a joint that was not tracked. Returns the frame index to hand back as the next `hint`.
 */
export function poseAt(table: FrameTable, ms: number, out: Float32Array, hint = 0): number {
  const { times, joints, slots } = table, size = slots.length * JOINT_FLOATS, index = frameIndexAt(times, ms, hint), next = Math.min(index + 1, table.count - 1);
  const t0 = times[index], span = times[next] - t0, u = span > 0 ? Math.min(1, Math.max(0, (ms - t0) / span)) : 0, a = index * size, b = next * size;
  for (let i = 0; i < size; i++) {
    const p = joints[a + i], q = joints[b + i];
    out[i] = p === p ? (q === q ? p + (q - p) * u : p) : (q === q && u >= 0.5 ? q : NaN);
  }
  return index;
}

export interface Colors { line: string; joint: string }
/** Draws one pose, fitted to the canvas by `framing` with the y axis up. Returns a number that changes with the pose, for tests and diagnostics to compare frames by. */
export function drawPose(ctx: CanvasRenderingContext2D, table: FrameTable, pose: Float32Array, framing: Framing, width: number, height: number, colors: Colors): number {
  ctx.clearRect(0, 0, width, height);
  const scale = Math.min(width, height) / framing.size, left = (width - framing.size * scale) / 2, top = (height - framing.size * scale) / 2;
  const px = (x: number) => left + (x - framing.x0) * scale, py = (y: number) => top + (framing.size - (y - framing.y0)) * scale;
  ctx.lineWidth = Math.max(1, 0.012 * framing.size * scale); ctx.lineCap = 'round'; ctx.strokeStyle = colors.line; ctx.fillStyle = colors.joint;
  const radius = Math.max(1, 0.012 * framing.size * scale); let checksum = 0;
  ctx.beginPath();
  for (let slot = 0; slot < table.slots.length; slot++) {
    const base = slot * JOINT_FLOATS;
    for (const [a, b] of table.bones) {
      const ax = pose[base + a * 3], ay = pose[base + a * 3 + 1], bx = pose[base + b * 3], by = pose[base + b * 3 + 1];
      if (ax === ax && bx === bx) { ctx.moveTo(px(ax), py(ay)); ctx.lineTo(px(bx), py(by)); }
    }
  }
  ctx.stroke(); ctx.beginPath();
  for (let slot = 0; slot < table.slots.length; slot++) {
    const base = slot * JOINT_FLOATS;
    for (let joint = 0; joint < 21; joint++) {
      const x = pose[base + joint * 3], y = pose[base + joint * 3 + 1];
      if (x === x) { const cx = px(x), cy = py(y); ctx.moveTo(cx + radius, cy); ctx.arc(cx, cy, radius, 0, Math.PI * 2); checksum += cx * 1.37 + cy * 2.11; }
    }
  }
  ctx.fill();
  return checksum;
}
