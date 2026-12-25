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
/**
 * The k-th smallest (0-based) of buf[0..n), reordering that range in place so every element after k is at least it.
 * Selection instead of a sort: the bone-length learner takes several medians over its window for every bone on every
 * capture, inside the capture call's 2 ms allowance, where comparator sorts cost about a fifth of the call.
 */
export function orderStatistic(buf: Float64Array, n: number, k: number): number {
  let lo = 0, hi = n - 1;
  while (lo < hi) {
    const pivot = buf[(lo + hi) >> 1];
    let i = lo, j = hi;
    while (i <= j) {
      while (buf[i] < pivot) i++;
      while (buf[j] > pivot) j--;
      if (i <= j) { const t = buf[i]; buf[i] = buf[j]; buf[j] = t; i++; j--; }
    }
    if (k <= j) hi = j; else if (k >= i) lo = i; else break;
  }
  return buf[k];
}
/** The median of buf[0..n), reordering it: the same value as sorting and averaging the two middle elements; 0 when empty. */
export function medianOf(buf: Float64Array, n: number): number {
  if (!n) return 0;
  const k = (n - 1) >> 1, lower = orderStatistic(buf, n, k);
  if (n & 1) return lower;
  let upper = Infinity;
  for (let i = k + 1; i < n; i++) if (buf[i] < upper) upper = buf[i];
  return (lower + upper) / 2;
}
let medianScratch = new Float64Array(64);
export function median(values: readonly number[]): number {
  const n = values.length;
  if (n > medianScratch.length) medianScratch = new Float64Array(n);
  for (let i = 0; i < n; i++) medianScratch[i] = values[i];
  return medianOf(medianScratch, n);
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

/** Pivoted small dense solve. A singular or nonfinite system never yields a candidate. */
export function solveSmall(matrix: readonly (readonly number[])[], rhs: readonly number[]): number[] | null {
  const n=rhs.length, a=matrix.map((row,i) => [...row,rhs[i]]);
  for(let c=0;c<n;c++) {
    let p=c;
    for(let r=c+1;r<n;r++) if(Math.abs(a[r][c])>Math.abs(a[p][c])) p=r;
    if(!Number.isFinite(a[p][c]) || Math.abs(a[p][c])<1e-15) return null;
    [a[c],a[p]]=[a[p],a[c]];
    for(let r=c+1;r<n;r++) {const f=a[r][c]/a[c][c]; for(let k=c;k<=n;k++) a[r][k]-=f*a[c][k];}
  }
  const x=Array(n).fill(0);
  for(let r=n-1;r>=0;r--) x[r]=(a[r][n]-a[r].slice(r+1,n).reduce((s,v,k)=>s+v*x[r+1+k],0))/a[r][r];
  return x.every(Number.isFinite) ? x : null;
}

/** Horn's weighted absolute orientation, solved by symmetric Jacobi eigendecomposition. */
export function rigidFit(source: readonly Point[], target: readonly Point[], weights: readonly number[]): { rotation: Quaternion; translation: Point } | null {
  const ids = weights.flatMap((w,i) => w > .01 && finitePoint(target[i]) ? [i] : []);
  if (ids.length < 3) return null;
  const total = ids.reduce((s,i) => s + weights[i], 0);
  const centroid = (p: readonly Point[]): Point => mul(ids.reduce<Point>((s,i) => add(s, mul(p[i], weights[i])), [0,0,0]), 1/total);
  const a = centroid(source), b = centroid(target);
  // Rank two is enough: a normal palm is planar. Weighted relative spread is scale invariant.
  const rankTwo = (points: readonly Point[], center:Point): boolean => {
    const c=Array.from({length:3},()=>[0,0,0]);
    for(const i of ids) {const v=sub(points[i],center);for(let r=0;r<3;r++) for(let k=0;k<3;k++) c[r][k]+=weights[i]*v[r]*v[k]/total;}
    const trace=c[0][0]+c[1][1]+c[2][2];
    const area=c[0][0]*c[1][1]-c[0][1]**2+c[0][0]*c[2][2]-c[0][2]**2+c[1][1]*c[2][2]-c[1][2]**2;
    return Number.isFinite(trace) && trace>1e-16 && area/trace**2>1e-4;
  };
  if (!rankTwo(source,a) || !rankTwo(target,b)) return null;
  const s = Array.from({length:3}, () => [0,0,0]);
  for (const i of ids) {
    const x = sub(source[i], a), y = sub(target[i], b);
    for (let r=0;r<3;r++) for (let c=0;c<3;c++) s[r][c] += weights[i]*x[r]*y[c];
  }
  const [[xx,xy,xz],[yx,yy,yz],[zx,zy,zz]] = s;
  const m = [[xx+yy+zz,yz-zy,zx-xz,xy-yx], [yz-zy,xx-yy-zz,xy+yx,xz+zx],
    [zx-xz,xy+yx,-xx+yy-zz,yz+zy], [xy-yx,xz+zx,yz+zy,-xx-yy+zz]];
  const v = Array.from({length:4}, (_,i) => Array.from({length:4}, (_,j) => Number(i === j)));
  for (let it=0;it<40;it++) {
    let p=0,q=1;
    for (let i=0;i<4;i++) for (let j=i+1;j<4;j++) if (Math.abs(m[i][j]) > Math.abs(m[p][q])) {p=i;q=j;}
    if (Math.abs(m[p][q]) < 1e-14) break;
    const angle = .5*Math.atan2(2*m[p][q],m[q][q]-m[p][p]), c=Math.cos(angle), sn=Math.sin(angle);
    const pp=m[p][p], qq=m[q][q], pq=m[p][q];
    for (let k=0;k<4;k++) if(k!==p && k!==q) {
      const kp=m[k][p], kq=m[k][q]; m[k][p]=m[p][k]=c*kp-sn*kq; m[k][q]=m[q][k]=sn*kp+c*kq;
    }
    m[p][p]=c*c*pp-2*c*sn*pq+sn*sn*qq; m[q][q]=sn*sn*pp+2*c*sn*pq+c*c*qq; m[p][q]=m[q][p]=0;
    for (let k=0;k<4;k++) {const kp=v[k][p], kq=v[k][q]; v[k][p]=c*kp-sn*kq; v[k][q]=sn*kp+c*kq;}
  }
  const k = m.reduce((best,row,i) => row[i] > m[best][best] ? i : best, 0);
  const rotation = normalizeQ([v[1][k],v[2][k],v[3][k],v[0][k]]);
  return {rotation, translation:sub(b,rotate(rotation,a))};
}

