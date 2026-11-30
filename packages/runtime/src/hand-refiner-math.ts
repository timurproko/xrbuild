/** Small dependency-free geometry primitives; quaternions are [x,y,z,w]. */
export type Point = readonly [number, number, number];
export type Quaternion = readonly [number, number, number, number];
export const add = (a: Point, b: Point): Point => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Point, b: Point): Point => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const mul = (a: Point, s: number): Point => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: Point, b: Point): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Point, b: Point): Point => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: Point): number => Math.hypot(...a);
export const distance = (a: Point, b: Point): number => norm(sub(a, b));
export const finitePoint = (a: Point): boolean => a.length === 3 && a.every(Number.isFinite);
export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));
export function median(values: readonly number[]): number {
  const a = [...values].sort((x, y) => x - y), n = a.length;
  return n ? (a[(n - 1) >> 1] + a[n >> 1]) / 2 : 0;
}
export function normalizeQ(q: Quaternion): Quaternion {
  const n = Math.hypot(...q);
  if (!Number.isFinite(n) || n < 1e-12) throw new RangeError('Invalid palm rotation');
  return q.map(v => v / n) as unknown as Quaternion;
}
export const conjugate = (q: Quaternion): Quaternion => [-q[0], -q[1], -q[2], q[3]];
export function product(a: Quaternion, b: Quaternion): Quaternion {
  return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1], a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
    a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3], a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
}
export function rotate(q: Quaternion, v: Point): Point {
  const t = mul(cross([q[0], q[1], q[2]], v), 2);
  return add(v, add(mul(t, q[3]), cross([q[0], q[1], q[2]], t)));
}
export function rotationVector(q: Quaternion): Point {
  const sign = q[3] < 0 ? -1 : 1, s = Math.hypot(q[0], q[1], q[2]);
  return s < 1e-12 ? [0, 0, 0] : mul([q[0], q[1], q[2]], 2 * Math.atan2(s, sign * q[3]) * sign / s);
}
export function fromRotationVector(v: Point): Quaternion {
  const a = norm(v), s = a < 1e-12 ? 0.5 : Math.sin(a / 2) / a;
  return normalizeQ([v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]);
}
