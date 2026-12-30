import type { PointerPreviewState } from '../../state/types.ts';

type Context = CanvasRenderingContext2D;
type Point = { x: number; y: number };
export const POINTER_PREVIEW_SIZE = { width: 720, height: 405 };

const rr = (ctx: Context, x: number, y: number, w: number, h: number, r: number) => { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); };
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`; };
const disc = (ctx: Context, x: number, y: number, r: number, color: string | CanvasGradient) => { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); };

function drawDot(ctx: Context, size: number, style: PointerPreviewState['look']['dotStyle'], color: string) {
  const c = size / 2, outer = size * 0.42;
  ctx.clearRect(0, 0, size, size); ctx.save(); ctx.globalAlpha = 0.9; ctx.fillStyle = color; ctx.beginPath();
  ctx.arc(c, c, outer, 0, Math.PI * 2);
  if (style !== 'dot') {
    ctx.arc(c, c, outer * 0.72, 0, Math.PI * 2, true);
    ctx.fill();
    if (style === 'ring-dot') { ctx.beginPath(); ctx.arc(c, c, outer * 0.22, 0, Math.PI * 2); }
  }
  // The prototype overpaints the plain ring, giving it a stronger rim than Ring with dot.
  ctx.fill(); ctx.restore();
}

// The hand is drawn the size of the controller, as when held: a little shorter than the controller, its palm as wide as
// the controller's head, its middle level with the controller's. Its ray leaves the middle fingertip, a point given in
// the hand's own units.
const HAND = { x: 128, y: 312, angle: 0.35, scale: 1.7 }, HAND_RAY_FROM = { x: 6, y: -42 };
const onHand = ({ x, y }: Point): Point => {
  const cos = Math.cos(HAND.angle), sin = Math.sin(HAND.angle);
  return { x: HAND.x + (x * cos - y * sin) * HAND.scale, y: HAND.y + (x * sin + y * cos) * HAND.scale };
};

function controller(ctx: Context, x: number, y: number, angle: number, down: boolean) {
  const face = () => { ctx.beginPath(); ctx.moveTo(-27, -2); ctx.bezierCurveTo(-28, -20, -14, -30, 2, -30); ctx.bezierCurveTo(18, -30, 29, -19, 29, -3); ctx.bezierCurveTo(29, 13, 18, 24, 3, 25); ctx.bezierCurveTo(-13, 26, -26, 15, -27, -2); ctx.closePath(); };
  const grip = () => { ctx.beginPath(); ctx.moveTo(-16, 6); ctx.bezierCurveTo(-19, 40, -15, 74, -8, 96); ctx.quadraticCurveTo(2, 104, 11, 95); ctx.bezierCurveTo(17, 74, 20, 40, 18, 6); ctx.closePath(); };
  const knob = (cx: number, cy: number, r: number) => {
    const g = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.4, r * 0.1, cx, cy, r);
    g.addColorStop(0, '#6b717d'); g.addColorStop(1, '#2f333a');
    disc(ctx, cx, cy, r + 1.2, '#15171b'); disc(ctx, cx, cy, r, g);
  };
  ctx.save(); ctx.translate(x, y); ctx.rotate(angle); ctx.scale(1.15, 1.15);
  ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 14; ctx.shadowOffsetY = 6; ctx.fillStyle = '#1c1e22'; grip(); ctx.fill(); face(); ctx.fill(); ctx.restore();
  // Draw the trigger before the head so the rim masks its travel.
  const t = down ? 3 : 0, tg = ctx.createLinearGradient(0, -38, 0, -24);
  tg.addColorStop(0, down ? '#a9bbff' : '#4a4f59'); tg.addColorStop(1, down ? '#5c76de' : '#25282e');
  ctx.fillStyle = tg; rr(ctx, -11, -37 + t, 22, 14, 7); ctx.fill();
  const hg = ctx.createLinearGradient(-19, 0, 20, 0);
  hg.addColorStop(0, '#16181c'); hg.addColorStop(0.3, '#3a3e46'); hg.addColorStop(0.6, '#2a2d33'); hg.addColorStop(1, '#131417');
  ctx.fillStyle = hg; grip(); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1; ctx.stroke();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.moveTo(-12, 40); ctx.quadraticCurveTo(1, 46, 14, 40); ctx.stroke();
  const fg = ctx.createLinearGradient(-22, -28, 20, 24); fg.addColorStop(0, '#565c67'); fg.addColorStop(1, '#2a2d34');
  ctx.fillStyle = fg; face(); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = 1.1; ctx.stroke();
  ctx.save(); ctx.translate(1, -2); ctx.scale(0.84, 0.84); face(); ctx.restore();
  const pg = ctx.createLinearGradient(0, -26, 0, 22); pg.addColorStop(0, '#3d424b'); pg.addColorStop(1, '#25282e');
  ctx.fillStyle = pg; ctx.fill(); ctx.strokeStyle = 'rgba(0,0,0,0.4)'; ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(1, -1, 22, Math.PI * 1.1, Math.PI * 1.55); ctx.stroke();
  disc(ctx, -9, -4, 11.5, '#111316');
  const sg = ctx.createRadialGradient(-11.5, -7.5, 1, -9, -4, 8.5); sg.addColorStop(0, '#6a707c'); sg.addColorStop(1, '#2c3036');
  disc(ctx, -9, -4, 8.5, sg); ctx.strokeStyle = 'rgba(255,255,255,0.14)'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(-9, -4, 6, 0, Math.PI * 2); ctx.stroke();
  knob(13, 6, 5); knob(15, -9, 5);
  ctx.fillStyle = 'rgba(255,255,255,0.55)'; ctx.font = '600 5px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('A', 13, 6.3); ctx.fillText('B', 15, -8.7); ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  disc(ctx, -1, 14, 2.8, '#15171b'); disc(ctx, -1, 14, 1.8, '#4a4f59');
  ctx.restore();
}

export function createPointerPreview(canvas: HTMLCanvasElement, initial: PointerPreviewState) {
  const ctx = canvas.getContext('2d');
  const art = canvas.ownerDocument.createElement('canvas');
  art.width = art.height = 128;
  const dotArt = art.getContext('2d');
  let state = initial, pressed = false;
  const paint = () => {
    if (!ctx) return;
    const { width, height } = POINTER_PREVIEW_SIZE, dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
    ctx.clearRect(0, 0, width, height);
    if (dotArt) drawDot(dotArt, art.width, state.look.dotStyle, state.look.dotColor);
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.35)'; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = '#1b2230'; rr(ctx, 170, 20, 380, 200, 14); ctx.fill(); ctx.restore();
    ctx.strokeStyle = 'rgba(255,255,255,0.10)'; ctx.lineWidth = 1; rr(ctx, 170, 20, 380, 200, 14); ctx.stroke();
    ctx.fillStyle = 'rgba(230,236,245,0.85)'; ctx.font = '600 15px system-ui, sans-serif'; ctx.fillText('UI Kit', 190, 52);
    ctx.fillStyle = 'rgba(230,236,245,0.45)'; ctx.font = '12px system-ui, sans-serif'; ctx.fillText('Point at a button and press the trigger', 190, 72);
    const ctl = state.models !== null, rightHit = { x: 502, y: 148 }, leftHit = { x: 220, y: 146 };
    const button = (x: number, text: string, hover: boolean, down: boolean) => {
      ctx.fillStyle = down ? '#4d6bd6' : hover ? '#33405e' : '#283247'; rr(ctx, x, 124 + (down ? 2 : 0), 140, 44, 10); ctx.fill();
      ctx.fillStyle = '#e6ecf5'; ctx.font = '500 14px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.fillText(text, x + 70, 151 + (down ? 2 : 0)); ctx.textAlign = 'left';
    };
    button(200, 'Start', state.handRay || state.handDot, false); button(380, 'Settings', ctl, ctl && pressed);
    // A faint shadow keeps a white beam readable on the light card.
    const beam = (a: Point, b: Point) => { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 3; const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y); g.addColorStop(0, rgba(state.look.rayColor, 0.85)); g.addColorStop(1, rgba(state.look.rayColor, 0.55)); ctx.strokeStyle = g; ctx.lineCap = 'round'; ctx.lineWidth = 3.2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.restore(); };
    const dot = (at: Point, down: boolean) => {
      if (!dotArt) return;
      const size = Math.round(16 * state.look.dotScale * (down ? 0.6 : 0.85)) * 2 + 2;
      ctx.drawImage(dotArt.canvas, at.x - size / 2, at.y - size / 2, size, size);
    };
    if (ctl) {
      // The right controller points at Settings; its ray leaves the front of the controller.
      const at = { x: 590, y: 270 }, angle = Math.atan2(rightHit.x - at.x, at.y - rightHit.y), front = 40;
      const tipAt = { x: at.x + Math.sin(angle) * front, y: at.y - Math.cos(angle) * front };
      if (state.controllerRay) beam(tipAt, rightHit);
      if (state.models === 'realistic') controller(ctx, at.x, at.y, angle, pressed);
      else if (state.models === 'simple') disc(ctx, tipAt.x, tipAt.y, 3, 'rgba(255,255,255,0.6)');
      if (state.controllerDot) dot(rightHit, pressed);
    }
    if (state.hands) {
      ctx.save(); ctx.translate(HAND.x, HAND.y); ctx.rotate(HAND.angle); ctx.scale(HAND.scale, HAND.scale); ctx.fillStyle = 'rgba(222,196,170,0.75)';
      rr(ctx, -18, -10, 36, 40, 12); ctx.fill();
      for (const [x, y, len] of [[-14, -34, 26], [-5, -42, 34], [4, -40, 32], [13, -32, 24], [20, -2, 22]]) { rr(ctx, x - 4, y, 8, len, 4); ctx.fill(); }
      ctx.restore();
      // A hand's dot shows with or without its ray: it points where the dot is either way.
      if (state.handRay) beam(onHand(HAND_RAY_FROM), leftHit);
      if (state.handDot) dot(leftHit, false);
    }
  };
  const press = (down: boolean) => { if (pressed !== down) { pressed = down; paint(); } };
  const onDown = (event: PointerEvent) => { canvas.setPointerCapture(event.pointerId); press(true); };
  const onUp = () => press(false);
  canvas.addEventListener('pointerdown', onDown);
  const releaseEvents = ['pointerup', 'pointercancel', 'lostpointercapture'] as const;
  for (const event of releaseEvents) canvas.addEventListener(event, onUp);
  paint();
  return {
    show(next: PointerPreviewState) { state = next; paint(); },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown);
      for (const event of releaseEvents) canvas.removeEventListener(event, onUp);
    },
  };
}
