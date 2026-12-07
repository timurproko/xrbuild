// The mouse cursor on a 3D display: on the panel the OS pointer is not part of the 3D picture, so the cursor
// is drawn in the scene where the mouse ray lands, and both eyes see it at its depth.
//   ring / ring-dot: a small ring that faces the viewer, tightens over a target and dips while the button is down.
//   arrow: a black arrow with a white outline and a soft shadow, parallel to the panel, its tip on the glass
//          (or just in front of the target under it), pulsing on click.
import * as THREE from 'three';
import type { PanelFrame } from '../../stereo.ts';
import type { Interactor } from './interactor.ts';
import { resolveCursorStyle, resolveEffectiveStyle, type CursorStyle, type EffectiveCursorStyle } from '../../cursor-style.ts';

export interface MouseCursorOptions {
  /** `auto` shows nothing until the runtime resolves it (setStyle) */
  style?: CursorStyle;
  color?: THREE.ColorRepresentation;
  /** ring radius in panel metres */
  radius?: number;
  /** arrow height, tip to tail, in panel metres */
  arrowHeight?: number;
  /** hide after this long without pointer movement (ms); 0 = never. Default: 2 s for the arrow, 3 s for rings */
  hideAfterMs?: number;
}

/** Arrow texture: square canvas, tip and outline in its pixels (y down). */
export const ARROW_TEXTURE_SIZE = 256;
const ARROW_POINTS: ReadonlyArray<readonly [number, number]> = [
  [72, 40], [72, 171], [105, 141], [126, 193], [149, 183], [128, 134], [172, 134],
];
const ARROW_TIP = ARROW_POINTS[0];
const ARROW_PIXEL_HEIGHT = 193 - 40;
/** Hover offset toward the viewer over a target, panel metres. */
export const ARROW_HOVER_OFFSET = 0.002;
const PULSE_MS = 200;

/**
 * Draws the arrow into a 2D context of ARROW_TEXTURE_SIZE square: soft shadow, thick white outline, black body.
 * Procedural, so no image ships with the runtime.
 */
export function drawArrow(ctx: CanvasRenderingContext2D): void {
  // Plain context path calls (no Path2D): the outline pass and the body pass each trace the arrow again.
  const trace = () => {
    ctx.beginPath();
    ARROW_POINTS.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  };
  ctx.clearRect(0, 0, ARROW_TEXTURE_SIZE, ARROW_TEXTURE_SIZE);
  ctx.lineJoin = 'round';
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetX = 3;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 20;
  trace();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#000000';
  trace();
  ctx.fill();
}

const CONTEXT_CALLS = ['beginPath', 'moveTo', 'lineTo', 'closePath', 'clearRect', 'save', 'restore', 'stroke', 'fill'] as const;

/**
 * The drawn arrow, or null where no usable 2D canvas exists (tests, workers, partial DOM shims): the cursor then
 * falls back to an untextured quad. Constructing a cursor never throws, so it can never take down a runtime.
 */
function arrowTexture(): THREE.Texture | null {
  try {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const canvas = document.createElement('canvas') as HTMLCanvasElement | null;
    const ctx = typeof canvas?.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!canvas || !ctx || CONTEXT_CALLS.some(name => typeof (ctx as unknown as Record<string, unknown>)[name] !== 'function')) return null;
    canvas.width = canvas.height = ARROW_TEXTURE_SIZE;
    drawArrow(ctx);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.premultiplyAlpha = true;
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    return texture;
  } catch {
    return null;
  }
}

/** A unit quad holding the texture, moved so that the arrow's tip is at the origin (the hotspot). */
function arrowGeometry(): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5 - ARROW_TIP[0] / ARROW_TEXTURE_SIZE, ARROW_TIP[1] / ARROW_TEXTURE_SIZE - 0.5, 0);
  return g;
}

export class MouseCursor extends THREE.Group {
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly dot: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly arrow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly radius: number;
  private readonly arrowHeight: number;
  private readonly hideAfterOption: number | undefined;
  private lastRay: THREE.Ray | null = null;
  private lastMoveAt = 0;
  private size = 1;
  private wasDown = false;
  private pulseAt = -Infinity;
  private _style: EffectiveCursorStyle;
  /** the requested style; `auto` until the runtime resolves it */
  readonly requestedStyle: CursorStyle;

  constructor(options: MouseCursorOptions = {}) {
    super();
    this.name = 'app-mouse-cursor';
    this.requestedStyle = resolveCursorStyle(options.style);
    this._style = resolveEffectiveStyle(this.requestedStyle, { stereo: false, pointerSpansPanel: false });
    this.radius = options.radius ?? 0.006;
    this.arrowHeight = options.arrowHeight ?? 0.012;
    this.hideAfterOption = options.hideAfterMs;
    const color = options.color ?? '#ffffff';
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 40), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthTest: false, depthWrite: false }));
    const map = arrowTexture();
    // Without a DOM (tests, workers) the quad is plain black; the page always has the drawn texture.
    this.arrow = new THREE.Mesh(arrowGeometry(), new THREE.MeshBasicMaterial({
      map, color: map ? '#ffffff' : '#000000', transparent: true, premultipliedAlpha: true,
      depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
    }));
    for (const m of [this.ring, this.dot, this.arrow]) { m.renderOrder = 1000; m.raycast = () => {}; }
    this.add(this.ring, this.dot, this.arrow);
    this.applyStyle();
    this.visible = false;
  }

  /** The style shown now. */
  get style(): EffectiveCursorStyle { return this._style; }

  /** Changes the shown style at run time (an automatic style follows the display and view). */
  setStyle(style: EffectiveCursorStyle): void {
    if (style === this._style) return;
    this._style = style;
    this.size = 1;
    this.applyStyle();
  }

  private get hideAfterMs(): number {
    return this.hideAfterOption ?? (this._style === 'arrow' ? 2000 : 3000);
  }

  private applyStyle(): void {
    const arrow = this._style === 'arrow';
    this.ring.visible = !arrow;
    this.dot.visible = false;
    this.arrow.visible = arrow;
  }

  /**
   * Per frame (Runtime calls this): places the cursor where `interactor.pointer` lands, on the panel
   * plane when nothing is under the mouse. `eye` is the viewer's world position (the centre eye).
   */
  update(interactor: Interactor, panel: PanelFrame, eye: THREE.Vector3, nowMs: number, dt: number): void {
    const p = interactor.pointer;
    if (!p || this._style === 'system') { this.visible = false; this.lastRay = null; this.wasDown = false; return; }
    if (!this.lastRay || !p.ray.origin.equals(this.lastRay.origin) || !p.ray.direction.equals(this.lastRay.direction)) {
      this.lastRay = p.ray.clone();
      this.lastMoveAt = nowMs;
    }
    if (p.down && !this.wasDown) { this.pulseAt = nowMs; this.lastMoveAt = nowMs; }
    this.wasDown = p.down;
    if (this.hideAfterMs > 0 && nowMs - this.lastMoveAt > this.hideAfterMs && !p.down) { this.visible = false; return; }
    if (this._style === 'arrow') { this.placeArrow(p, panel, eye, nowMs); return; }
    let at = p.world;
    if (!at) {
      at = glassPoint(p.ray, panel);
      if (!at) { this.visible = false; return; }
    }
    this.visible = true;
    this.position.copy(at);
    this.lookAt(eye);
    // Size: panel metres -> world; tighter over a target, smaller while pressed.
    const want = (p.target ? 0.75 : 1) * (p.down ? 0.6 : 1);
    this.size += (want - this.size) * (1 - Math.exp(-18 * dt));
    const s = this.radius * panel.scale * this.size;
    this.scale.setScalar(s);
    this.ring.material.opacity = p.target ? 1 : 0.8;
    this.dot.visible = this._style === 'ring-dot' && !!p.target?.enabled;
  }

  private placeArrow(p: NonNullable<Interactor['pointer']>, panel: PanelFrame, eye: THREE.Vector3, nowMs: number): void {
    // Over a target: at the hit, moved toward the viewer so it never sinks into the target. Otherwise on the glass.
    const hit = p.target ? p.hit : null;
    const at = hit ? hit.clone().add(eye.clone().sub(hit).normalize().multiplyScalar(ARROW_HOVER_OFFSET * panel.scale)) : glassPoint(p.ray, panel);
    if (!at) { this.visible = false; return; }
    this.visible = true;
    this.position.copy(at);
    // Parallel to the panel, not billboarded: the arrow lies on the glass like the pointer it replaces.
    this.quaternion.copy(panel.quaternion);
    const t = Math.min(1, Math.max(0, (nowMs - this.pulseAt) / PULSE_MS));
    const pulse = 0.8 + 0.2 * (1 - (1 - t) * (1 - t));  // 0.8 -> 1, ease-out
    this.scale.setScalar(this.arrowHeight * (ARROW_TEXTURE_SIZE / ARROW_PIXEL_HEIGHT) * panel.scale * pulse);
  }
}

/** Where a world ray meets the glass (panel-frame plane z = 0), or null. */
function glassPoint(ray: THREE.Ray, panel: PanelFrame): THREE.Vector3 | null {
  const r = ray.clone().applyMatrix4(panel.toPanel);
  if (Math.abs(r.direction.z) < 1e-6) return null;
  const t = -r.origin.z / r.direction.z;
  if (t < 0) return null;
  return panel.pointToWorld([r.origin.x + r.direction.x * t, r.origin.y + r.direction.y * t, 0], new THREE.Vector3());
}
