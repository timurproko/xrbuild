const W = 720, H = 405, CENTER_X = W / 2;     // the view in scene units, the Pointer preview's art size
const TILE = 8;                                       // CSS px per Foveation tile at Render scale 100%
const HORIZON = 250;                                  // the floor's horizon in scene units
const INSET_PIXELS = 12;                              // headset pixels across the inset at 100%

function bands(v: number): [number, number, number] {
  if (v <= 0) return [Infinity, Infinity, Infinity];
  const half = 1.3 - 0.8 * v;
  return [half, half + 0.38, half + 0.7 - 0.15 * v];
}

const disc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

function shadowOnFloor(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) { ctx.save(); ctx.fillStyle = 'rgba(0,0,0,0.28)'; ctx.beginPath(); ctx.ellipse(x, y, r * 1.1, r * 0.32, 0, 0, Math.PI * 2); ctx.fill(); ctx.restore(); }
function ball(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, base: string, light: string) {
  shadowOnFloor(ctx, x + r * 0.15, y + r * 0.95, r);
  disc(ctx, x, y, r, base); disc(ctx, x - r * 0.3, y - r * 0.32, r * 0.42, light);
}
function cube(ctx: CanvasRenderingContext2D, x: number, y: number, s: number, front: string, side: string, top: string) {
  const d = s * 0.35;
  shadowOnFloor(ctx, x + s * 0.55, y + s + 1, s * 0.62);
  ctx.fillStyle = front; ctx.fillRect(x, y, s, s);
  ctx.fillStyle = side; ctx.beginPath(); ctx.moveTo(x + s, y); ctx.lineTo(x + s + d, y - d); ctx.lineTo(x + s + d, y + s - d); ctx.lineTo(x + s, y + s); ctx.closePath(); ctx.fill();
  ctx.fillStyle = top; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + d, y - d); ctx.lineTo(x + s + d, y - d); ctx.lineTo(x + s, y); ctx.closePath(); ctx.fill();
}
const VIOLET = ['#8f73d6', '#b99bff'], TEAL = ['#4cbcae', '#12808a', '#8fe6da'], ORANGE = ['#e39a4a', '#ffc27a'], PINK = ['#e07c96', '#a2405a', '#f7b8c8'];

function roomShapes(ctx: CanvasRenderingContext2D) {
  ball(ctx, 279, 303, 30, VIOLET[0], VIOLET[1]);
  cube(ctx, 403, 272, 46, TEAL[0], TEAL[1], TEAL[2]);
  ball(ctx, 62, 350, 21, ORANGE[0], ORANGE[1]);
  cube(ctx, 612, 318, 36, PINK[0], PINK[1], PINK[2]);
}

function room(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number) {
  ctx.save(); ctx.lineWidth = 1;
  ctx.strokeStyle = 'rgba(215,220,229,0.08)';
  for (let x = Math.floor((x0 - CENTER_X) / 48) * 48 + CENTER_X; x <= x1; x += 48) { ctx.beginPath(); ctx.moveTo(x, Math.min(y0, HORIZON)); ctx.lineTo(x, HORIZON); ctx.stroke(); }
  for (let y = HORIZON - 48; y >= y0 - 48; y -= 48) { ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  const fade = ctx.createLinearGradient(0, HORIZON, 0, HORIZON + 90);
  fade.addColorStop(0, 'rgba(134,164,255,0.04)'); fade.addColorStop(1, 'rgba(134,164,255,0.30)');
  ctx.strokeStyle = fade;
  const bottom = Math.max(y1, HORIZON + 1), reach = Math.max(CENTER_X - x0, x1 - CENTER_X);
  const n = Math.ceil(reach * 300 / (54 * Math.max(1, bottom - HORIZON))) + 1;
  for (let i = -Math.min(n, 400); i <= Math.min(n, 400); i++) {
    ctx.beginPath(); ctx.moveTo(CENTER_X, HORIZON); ctx.lineTo(CENTER_X + i * 54 * (bottom - HORIZON) / 300, bottom); ctx.stroke();
  }
  for (let z = 60; z > 0.5; z *= 0.72) { const y = HORIZON + 1500 / z; if (y > bottom) break; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke(); }
  ctx.fillStyle = 'rgba(134,164,255,0.28)'; ctx.fillRect(x0, HORIZON - 1, x1 - x0, 2);
  ctx.restore();
}

function scene(ctx: CanvasRenderingContext2D, rect: { x0: number; y0: number; x1: number; y1: number }) {
  room(ctx, rect.x0, rect.y0, rect.x1, rect.y1);
  roomShapes(ctx);
}

function tileLevel(w: number, h: number, v: number, tx: number, ty: number, tile = TILE) {
  const [b1, b2, b3] = bands(v), rx = w / 2, ry = h / 2;
  const d = Math.hypot((tx + tile / 2 - rx) / rx, (ty + tile / 2 - ry) / ry);
  return d >= b3 ? 3 : d >= b2 ? 2 : d >= b1 ? 1 : 0;
}

/** One eye's view, w x h CSS px, at Foveation v; Render scale sets the size of Foveation's tiles and blocks. */
function view(w: number, h: number, dpr: number, v: number, scale: number) {
  const full = document.createElement('canvas'); full.width = Math.round(w * dpr); full.height = Math.round(h * dpr);
  const f = full.getContext('2d')!, k = w / W;
  f.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
  scene(f, { x0: -2, y0: -2, x1: W + 2, y1: H + 2 });
  if (v <= 0) return full;
  const levels = [full];
  for (let level = 1; level <= 3; level++) {
    const detail = scale / 2 ** level, c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * detail)); c.height = Math.max(1, Math.round(h * detail));
    const g = c.getContext('2d')!; g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(full, 0, 0, c.width, c.height);
    levels.push(c);
  }
  const out = document.createElement('canvas'); out.width = full.width; out.height = full.height;
  const o = out.getContext('2d')!; o.drawImage(full, 0, 0); o.imageSmoothingEnabled = false;
  const tile = TILE / scale;
  for (let j = 0; j * tile < h; j++) for (let i = 0; i * tile < w; i++) {
    const tx = i * tile, ty = j * tile, level = tileLevel(w, h, v, tx, ty, tile);
    if (!level) continue;
    // Rounded device-pixel edges meet without seams, including at fractional display scales.
    const x0 = Math.round(tx * dpr), y0 = Math.round(ty * dpr);
    const x1 = Math.min(full.width, Math.round((tx + tile) * dpr)), y1 = Math.min(full.height, Math.round((ty + tile) * dpr));
    const src = levels[level], fx = src.width / full.width, fy = src.height / full.height;
    // The room is transparent, so the sharp tile must not show through its coarse replacement.
    o.clearRect(x0, y0, x1 - x0, y1 - y0);
    o.drawImage(src, x0 * fx, y0 * fy, (x1 - x0) * fx, (y1 - y0) * fy, x0, y0, x1 - x0, y1 - y0);
  }
  return out;
}

const SAMPLES = [[-0.125, -0.375], [0.375, -0.125], [-0.375, 0.125], [0.125, 0.375]];
/** What the inset looks at, in scene units: where, the surface behind, the colour and the edge as a signed distance. */
function insetSubject() {
  const c = { x: 279, y: 303 }, r = 30, at = { x: c.x + r * Math.SQRT1_2, y: c.y - r * Math.SQRT1_2 };
  return { at, bg: '#161c25', fg: VIOLET[0], inside: (x: number, y: number) => Math.hypot(x - c.x, y - c.y) - r };
}
const pixelsLabel = (s: number) => { const p = Math.round(s * s * 100) / 100; return `${p}× pixels`; };

function inset(ctx: CanvasRenderingContext2D, w: number, h: number, scale: number, antialias: string) {
  const k = w / W, subject = insetSubject();
  const r = Math.max(32, Math.round(60 * k)), margin = Math.max(10, Math.round(w * 0.028));
  const cx = w - r - margin, cy = r + margin;
  const seen = 7, n = INSET_PIXELS * scale, cell = (2 * seen) / n, px = (2 * r) / n;
  const sx = subject.at.x * k, sy = subject.at.y * k;
  const ring = Math.max(5, seen * k), ang = Math.atan2(cy - sy, cx - sx);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(sx, sy, ring, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.28)'; ctx.beginPath(); ctx.moveTo(sx + Math.cos(ang) * ring, sy + Math.sin(ang) * ring); ctx.lineTo(cx - Math.cos(ang) * r, cy - Math.sin(ang) * r); ctx.stroke();
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 4; disc(ctx, cx, cy, r, subject.bg); ctx.restore();
  ctx.save(); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  const multisample = antialias !== 'off';
  const x0 = cx - r, y0 = cy - r;
  const cells = Math.ceil(n) + 1;
  const fg = subject.fg;
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    let covered = 0;
    const probes = multisample ? SAMPLES : [[0, 0]];
    for (const [ox, oy] of probes) {
      const u = (i + 0.5 + ox) * cell - seen, v = (j + 0.5 + oy) * cell - seen;
      if (subject.inside(subject.at.x + u, subject.at.y + v) <= 0) covered++;
    }
    if (!covered) continue;
    ctx.globalAlpha = covered / probes.length; ctx.fillStyle = fg;
    const left = Math.round(x0 + i * px), top = Math.round(y0 + j * px);
    ctx.fillRect(left, top, Math.round(x0 + (i + 1) * px) - left, Math.round(y0 + (j + 1) * px) - top);
  }
  ctx.globalAlpha = 1;
  if (px >= 5) {
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    for (let i = 1; i < cells; i++) {
      const x = Math.round(x0 + i * px) + 0.5, y = Math.round(y0 + i * px) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, y0); ctx.lineTo(x, y0 + 2 * r); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x0 + 2 * r, y); ctx.stroke();
    }
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, r - 0.5, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = 'rgba(230,236,245,0.62)'; ctx.font = '500 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  ctx.fillText(pixelsLabel(scale), cx, cy + r + 6);
  ctx.restore();
}

/** Draws the preview into the canvas box. */
function draw(canvas: HTMLCanvasElement, { scale = 1, antialias = 'auto', foveation = 0 }: { scale?: number; antialias?: string; foveation?: number } = {}) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h) return;
  canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d')!; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(view(w, h, dpr, foveation, scale), 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); inset(ctx, w, h, scale, antialias);
}


export { draw, bands, tileLevel, pixelsLabel, TILE };
