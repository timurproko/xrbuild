// Render preview: one eye's view as a headset draws it at a Foveation value, with the frame Render scale draws outlined
// against it. Foveation: the centre stays at full detail; tiles further out are drawn from a copy at 1/2, 1/4 or 1/8 of
// the detail, and the coarse bands grow inward as the value rises. Blocks are enlarged so they show at this size.
// Render scale never changes the picture: an outline shows the frame's size against the eye, on the eye's edge at 100%,
// inside it below 100%, and above 100% the eye shrinks to 1/scale inside a frame that fills the box. Canvas 2D only.

const TILE = 8;                       // CSS px per tile; blocks are 2, 4 or 8 CSS px inside it
const SCENE_H = 190;                  // the sample room is laid out for a view this tall and scaled to the real one
const CORNER = 0.16;                  // corner radius as a share of a rectangle's shorter side
const LINE = 1.5, DASH = [5, 4];      // the frame outline, CSS px
const BAND = 0.1;                     // opacity of the accent between the eye and a larger frame

/** Where each band starts, as an ellipse distance from the centre (1 = the middle of an edge, about 1.4 = a corner). */
function bands(v: number): [number, number, number] {
  if (v <= 0) return [Infinity, Infinity, Infinity];
  const half = 1.3 - 0.8 * v;
  return [half, half + 0.38, half + 0.7 - 0.15 * v];
}

/** The eye and the frame in a box w x h CSS px at Render scale s, each as { x, y, w, h }, centred. */
type Box = { x: number; y: number; w: number; h: number };
function layout(w: number, h: number, s: number): { eye: Box; frame: Box } {
  const ew = s > 1 ? Math.round(w / s) : w, eh = s > 1 ? Math.round(h / s) : h;
  const fw = s > 1 ? w : Math.round(w * s), fh = s > 1 ? h : Math.round(h * s);
  return { eye: { x: Math.round((w - ew) / 2), y: Math.round((h - eh) / 2), w: ew, h: eh }, frame: { x: Math.round((w - fw) / 2), y: Math.round((h - fh) / 2), w: fw, h: fh } };
}

type Ctx = CanvasRenderingContext2D;
function rounded(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const radius = (w: number, h: number) => Math.round(Math.min(w, h) * CORNER);

function sphere(ctx: Ctx, x: number, y: number, r: number, light: string, dark: string) {
  const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
  g.addColorStop(0, light); g.addColorStop(1, dark);
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
}

function cube(ctx: Ctx, x: number, y: number, s: number, front: string, side: string, top: string) {
  const d = s * 0.35;
  ctx.fillStyle = front; ctx.fillRect(x, y, s, s);
  ctx.fillStyle = side; ctx.beginPath(); ctx.moveTo(x + s, y); ctx.lineTo(x + s + d, y - d); ctx.lineTo(x + s + d, y + s - d); ctx.lineTo(x + s, y + s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d, y - d); ctx.lineTo(x + s + d, y - d); ctx.lineTo(x + s, y); ctx.closePath(); ctx.fill();
}

/** A plain room: a gridded wall and floor with a few shapes, fine lines everywhere so coarser tiles show. */
function scene(ctx: Ctx, w: number, h: number) {
  const horizon = h * 0.58, cx = w / 2;
  const wall = ctx.createLinearGradient(0, 0, 0, horizon);
  wall.addColorStop(0, '#2c3648'); wall.addColorStop(1, '#202938');
  ctx.fillStyle = wall; ctx.fillRect(0, 0, w, horizon);
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(215,220,229,.13)';
  for (let x = cx % 12 - 12; x < w + 12; x += 12) { ctx.beginPath(); ctx.moveTo(x + .5, 0); ctx.lineTo(x + .5, horizon); ctx.stroke(); }
  for (let y = horizon - 12; y > -12; y -= 12) { ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); ctx.stroke(); }
  ctx.fillStyle = '#151b25'; ctx.fillRect(0, horizon - 3, w, 3);
  const floor = ctx.createLinearGradient(0, horizon, 0, h);
  floor.addColorStop(0, '#1a2230'); floor.addColorStop(1, '#2b3441');
  ctx.fillStyle = floor; ctx.fillRect(0, horizon, w, h - horizon);
  ctx.strokeStyle = 'rgba(134,164,255,.34)';
  for (let i = -60; i <= 60; i++) { ctx.beginPath(); ctx.moveTo(cx, horizon); ctx.lineTo(cx + i * h * 0.14, h + h * 0.4); ctx.stroke(); }
  for (let k = 1; k <= 10; k++) { const y = horizon + (h - horizon) * Math.pow(k / 10, 1.8); ctx.beginPath(); ctx.moveTo(0, y + .5); ctx.lineTo(w, y + .5); ctx.stroke(); }
  // Shapes on the floor: two near the middle and one near each side, so the centre and the edges both have something to see.
  const ground = horizon + (h - horizon) * 0.42;
  sphere(ctx, cx - h * 0.2, ground - 8, 15, '#b99bff', '#4a3478');
  cube(ctx, cx + h * 0.1, ground - 22, 22, '#5fd3c4', '#12808a', '#8fe6da');
  sphere(ctx, h * 0.16, ground + 14, 11, '#ffc27a', '#8a4b12');
  cube(ctx, w - h * 0.26, ground + 2, 18, '#f28fa8', '#a2405a', '#f7b8c8');
}

/** The detail level (0 full, 1 to 3 = 1/2, 1/4, 1/8) of the tile whose corner is (tx, ty) in a w x h view, by its centre's ellipse distance. */
function tileLevel(w: number, h: number, v: number, tx: number, ty: number): number {
  const [b1, b2, b3] = bands(v), rx = w / 2, ry = h / 2;
  const d = Math.hypot((tx + TILE / 2 - rx) / rx, (ty + TILE / 2 - ry) / ry);
  return d >= b3 ? 3 : d >= b2 ? 2 : d >= b1 ? 1 : 0;
}

/** The eye at a Foveation value, w x h CSS px: full detail in the middle, tiles further out drawn from coarser copies. */
function view(w: number, h: number, dpr: number, v: number): HTMLCanvasElement {
  const full = document.createElement('canvas'); full.width = Math.round(w * dpr); full.height = Math.round(h * dpr);
  const f = full.getContext('2d')!, k = h / SCENE_H; f.scale(dpr * k, dpr * k); scene(f, w / k, SCENE_H);
  if (v <= 0) return full;
  const levels = [full]; let previous = full;
  for (let level = 1; level <= 3; level++) {
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w / 2 ** level)); c.height = Math.max(1, Math.round(h / 2 ** level));
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(previous, 0, 0, c.width, c.height);
    levels.push(c); previous = c;
  }
  const out = document.createElement('canvas'); out.width = full.width; out.height = full.height;
  const o = out.getContext('2d')!; o.drawImage(full, 0, 0); o.imageSmoothingEnabled = false;
  for (let ty = 0; ty < h; ty += TILE) for (let tx = 0; tx < w; tx += TILE) {
    const level = tileLevel(w, h, v, tx, ty);
    if (!level) continue;
    const s = 2 ** level, src = levels[level], tw = Math.min(TILE, w - tx), th = Math.min(TILE, h - ty);
    o.drawImage(src, tx / s, ty / s, tw / s, th / s, tx * dpr, ty * dpr, tw * dpr, th * dpr);
  }
  return out;
}

/** Draws the eye and the frame outline into the canvas box; the card shows through around them. */
function draw(canvas: HTMLCanvasElement, { scale = 1, foveation = 0, accent = '#86a4ff' }: { scale?: number; foveation?: number; accent?: string } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!; ctx.clearRect(0, 0, canvas.width, canvas.height);
  const { eye, frame } = layout(w, h, scale);
  ctx.save(); ctx.scale(dpr, dpr);
  // A frame larger than the eye: the extra pixels as a faint accent band around it.
  if (scale > 1) { ctx.globalAlpha = BAND; ctx.fillStyle = accent; rounded(ctx, frame.x, frame.y, frame.w, frame.h, radius(frame.w, frame.h)); ctx.fill(); ctx.globalAlpha = 1; }
  ctx.save(); rounded(ctx, eye.x, eye.y, eye.w, eye.h, radius(eye.w, eye.h)); ctx.clip();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(view(eye.w, eye.h, dpr, foveation), Math.round(eye.x * dpr), Math.round(eye.y * dpr)); ctx.restore();
  // The frame Render scale draws, inset by half the line so it stays inside the box.
  const i = LINE / 2; ctx.lineWidth = LINE; ctx.setLineDash(DASH); ctx.strokeStyle = accent;
  rounded(ctx, frame.x + i, frame.y + i, frame.w - LINE, frame.h - LINE, Math.max(0, radius(frame.w, frame.h) - i)); ctx.stroke();
  ctx.restore();
}


export { draw, bands, layout, tileLevel, TILE };
