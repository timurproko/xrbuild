// The box of panel metres a whole take is drawn in, worked out from the valid joint positions the reader sees.

const KEEP_POINTS = 60000;

/**
 * Keeps an evenly thinned sample of at most about 60000 points, in the order they arrive: whenever it doubles, every other
 * point goes and the gap between kept points doubles. Only points pushed count, so a sparse take is judged by its valid joints.
 */
export class PointSampler {
  xs = []; ys = []; #stride = 1; #seen = 0;
  push(x, y) {
    if (this.#seen++ % this.#stride) return;
    this.xs.push(x); this.ys.push(y);
    if (this.xs.length >= KEEP_POINTS * 2) { this.xs = this.xs.filter((_, index) => index % 2 === 0); this.ys = this.ys.filter((_, index) => index % 2 === 0); this.#stride *= 2; }
  }
  /**
   * The sample's box, spanning all but the most extreme 0.2% on each side so one tracker glitch does not shrink every other
   * pose, padded by 12%. Null when no valid joint was ever seen.
   */
  framing() {
    if (!this.xs.length) return null;
    const span = values => { const sorted = Float32Array.from(values).sort(), cut = Math.floor(sorted.length * 0.002); return [sorted[cut], sorted[sorted.length - 1 - cut]]; };
    const [xa, xb] = span(this.xs), [ya, yb] = span(this.ys), size = Math.max(xb - xa, yb - ya, 0.05), pad = size * 0.12;
    return { x0: (xa + xb) / 2 - size / 2 - pad, y0: (ya + yb) / 2 - size / 2 - pad, size: size + pad * 2 };
  }
}
