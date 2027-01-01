// The mouse cursor on a 3D display: on the panel the OS pointer is not part of the 3D picture, so the cursor
// is drawn in the scene where the mouse ray lands, and both eyes see it at its depth.
//   ring / ring-dot: a small ring that faces the viewer, tightens over a target and dips while the button is down.
//   arrow: a black arrow with a white outline and a soft shadow, parallel to the panel, its tip on the surface under
//          it (a control's face, or the glass over empty space), pulsing on click.
//   pointer: the system pointer drawn in the scene (white with a tail and a black edge), placed and behaving as the arrow;
//          `system` shows it where the operating system's pointer is not part of the 3D picture.
// Every one of them is sized by the cursor scale.
import * as THREE from 'three';
import { clearOverlayDepth, outsideCrop, type PanelFrame } from '../../stereo.ts';
import { nearestSurface, type Interactor } from './interactor.ts';
import { resolveCursorScale, resolveCursorStyle, resolveEffectiveStyle, type CursorStyle, type EffectiveCursorStyle } from '../../cursor-style.ts';
import { ARROW_PIXEL_HEIGHT, ARROW_TEXTURE_METRES, ARROW_TEXTURE_SIZE, ARROW_TIP, POINTER_TIP, RING_DOT_RATIO, RING_HOVER_SCALE, RING_INNER_RATIO, RING_OPACITY, RING_RADIUS_METRES, drawArrow, drawPointer } from './cursor-drawing.ts';
export { ARROW_TEXTURE_SIZE, drawArrow, drawPointer } from './cursor-drawing.ts';

export interface MouseCursorOptions {
  /** `auto` shows nothing until the runtime resolves it (setStyle) */
  style?: CursorStyle;
  color?: THREE.ColorRepresentation;
  /** ring radius in panel metres */
  radius?: number;
  /** arrow height, tip to tail, in panel metres (the drawn system pointer is the same height) */
  arrowHeight?: number;
  /** a factor on every drawn cursor's size, CURSOR_SCALE.min to .max; default 1 */
  scale?: number;
  /** hide after this long without pointer movement (ms); 0 = never. Default: 2 s for the arrow, 3 s for rings */
  hideAfterMs?: number;
}

/**
 * Offset toward the viewer from the surface under the cursor, panel metres: none. The cursor is drawn last with the
 * depth test off, so it cannot sink into or z-fight the surface; its tip (or the ring's centre) sits on it exactly.
 */
export const ARROW_HOVER_OFFSET = 0;
const PULSE_MS = 200;

const CONTEXT_CALLS = ['beginPath', 'moveTo', 'lineTo', 'closePath', 'clearRect', 'save', 'restore', 'stroke', 'fill'] as const;

/**
 * The drawn arrow, or null where no usable 2D canvas exists (tests, workers, partial DOM shims): the cursor then
 * falls back to an untextured quad. Constructing a cursor never throws, so it can never take down a runtime.
 */
function cursorTexture(draw: (ctx: CanvasRenderingContext2D) => void): THREE.Texture | null {
  try {
    if (typeof document === 'undefined' || typeof document.createElement !== 'function') return null;
    const canvas = document.createElement('canvas') as HTMLCanvasElement | null;
    const ctx = typeof canvas?.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!canvas || !ctx || CONTEXT_CALLS.some(name => typeof (ctx as unknown as Record<string, unknown>)[name] !== 'function')) return null;
    canvas.width = canvas.height = ARROW_TEXTURE_SIZE;
    draw(ctx);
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

/** A unit quad holding a texture, moved so that the drawing's tip is at the origin (the hotspot). */
function tipGeometry(tip: readonly [number, number]): THREE.PlaneGeometry {
  const g = new THREE.PlaneGeometry(1, 1);
  g.translate(0.5 - tip[0] / ARROW_TEXTURE_SIZE, tip[1] / ARROW_TEXTURE_SIZE - 0.5, 0);
  return g;
}

/** A quad lying on the panel with a drawn cursor; without a usable 2D canvas, an untextured quad of `fallback` colour. */
function drawnQuad(draw: (ctx: CanvasRenderingContext2D) => void, tip: readonly [number, number], fallback: string): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const map = cursorTexture(draw);
  return new THREE.Mesh(tipGeometry(tip), outsideCrop(new THREE.MeshBasicMaterial({
    map, color: map ? '#ffffff' : fallback, transparent: true, premultipliedAlpha: true,
    depthTest: false, depthWrite: false, side: THREE.DoubleSide, toneMapped: false,
  })));
}

export class MouseCursor extends THREE.Group {
  private readonly ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly dot: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private readonly arrow: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly pointer: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly radius: number;
  private _scale: number;
  private readonly arrowHeight: number;
  private readonly hideAfterOption: number | undefined;
  private lastRay: THREE.Ray | null = null;
  private lastMoveAt = 0;
  private size = 1;
  private wasDown = false;
  private pulseAt = -Infinity;
  private _style: EffectiveCursorStyle;
  /** the requested style; `auto` until the runtime resolves it (the runtime updates it when the style changes) */
  requestedStyle: CursorStyle;

  constructor(options: MouseCursorOptions = {}) {
    super();
    this.name = 'app-mouse-cursor';
    this.userData.ambientOcclusion = false;
    this.requestedStyle = resolveCursorStyle(options.style);
    this._style = resolveEffectiveStyle(this.requestedStyle, { stereo: false, pointerSpansPanel: false });
    this.radius = options.radius ?? RING_RADIUS_METRES;
    this.arrowHeight = options.arrowHeight ?? ARROW_TEXTURE_METRES * ARROW_PIXEL_HEIGHT / ARROW_TEXTURE_SIZE;
    this._scale = resolveCursorScale(options.scale);
    this.hideAfterOption = options.hideAfterMs;
    const color = options.color ?? '#ffffff';
    this.ring = new THREE.Mesh(new THREE.RingGeometry(RING_INNER_RATIO, 1, 40), outsideCrop(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: RING_OPACITY, depthTest: false, depthWrite: false })));
    this.dot = new THREE.Mesh(new THREE.CircleGeometry(RING_DOT_RATIO, 24), outsideCrop(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: RING_OPACITY, depthTest: false, depthWrite: false })));
    // Without a DOM (tests, workers) the quads are plain; the page always has the drawn textures.
    this.arrow = drawnQuad(drawArrow, ARROW_TIP, '#000000');
    this.pointer = drawnQuad(drawPointer, POINTER_TIP, '#ffffff');
    // Three sorts transparent groups before meshes. Hands occupy the last finite group;
    // the cursor follows them even if the app added it to the scene first.
    this.renderOrder = Infinity;
    for (const m of [this.ring, this.arrow, this.pointer, this.dot]) {
      m.raycast = () => {};
      // Only the ring can draw alongside another mesh (its dot). Clear once per eye.
      if (m !== this.dot) m.onBeforeRender = clearOverlayDepth;
    }
    this.dot.renderOrder = 1;
    this.add(this.ring, this.dot, this.arrow, this.pointer);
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

  /** The size factor on every drawn cursor. */
  get cursorScale(): number { return this._scale; }

  /** Changes the size factor at run time; an invalid value means the default, 1. */
  setScale(scale: number): void {
    this._scale = resolveCursorScale(scale);
  }

  /** The arrow and the drawn system pointer lie on the panel; the rings face the viewer. */
  private get flat(): boolean {
    return this._style === 'arrow' || this._style === 'pointer';
  }

  private get hideAfterMs(): number {
    return this.hideAfterOption ?? (this.flat ? 2000 : 3000);
  }

  private applyStyle(): void {
    this.ring.visible = !this.flat;
    this.dot.visible = false;
    this.arrow.visible = this._style === 'arrow';
    this.pointer.visible = this._style === 'pointer';
  }

  /**
   * Per frame (Runtime calls this): places the cursor where `interactor.pointer` lands, on the panel
   * plane when nothing is under the mouse. `eye` is the viewer's world position (the centre eye).
   */
  update(interactor: Interactor, panel: PanelFrame, eye: THREE.Vector3, nowMs: number, dt: number,
    surface?: (ray: THREE.Ray) => THREE.Vector3 | null, sceneSurfaces = true): void {
    const p = interactor.pointer;
    if (!p || this._style === 'system') { this.visible = false; this.lastRay = null; this.wasDown = false; return; }
    if (!this.lastRay || !p.ray.origin.equals(this.lastRay.origin) || !p.ray.direction.equals(this.lastRay.direction)) {
      this.lastRay = p.ray.clone();
      this.lastMoveAt = nowMs;
    }
    if (p.down && !this.wasDown) { this.pulseAt = nowMs; this.lastMoveAt = nowMs; }
    this.wasDown = p.down;
    if (this.hideAfterMs > 0 && nowMs - this.lastMoveAt > this.hideAfterMs && !p.down) { this.visible = false; return; }
    const at = this.depthPoint(p, interactor, panel, eye, surface, sceneSurfaces);
    if (!at) { this.visible = false; return; }
    if (this.flat) { this.placeArrow(at, panel, nowMs); return; }
    this.visible = true;
    this.position.copy(at);
    this.lookAt(eye);
    // Size: panel metres -> world; tighter over a target, smaller while pressed.
    const want = (p.target ? RING_HOVER_SCALE : 1) * (p.down ? 0.6 : 1);
    this.size += (want - this.size) * (1 - Math.exp(-18 * dt));
    const s = this.radius * this._scale * panel.scale * this.size;
    this.scale.setScalar(s);
    this.ring.material.opacity = p.target ? 1 : 0.8;
    this.dot.visible = this._style === 'ring-dot' && !!p.target?.enabled;
  }

  /**
   * Where every style sits, so its stereo depth is the surface under it: the point a held target drags; else the
   * front-most visible surface under the ray of a control (cap face, switch thumb or track, dial knob, slider handle,
   * tray), a raised panel or a React component. Use the target hit outside a control's mesh and glass in empty space.
   */
  private depthPoint(p: NonNullable<Interactor['pointer']>, interactor: Interactor, panel: PanelFrame, eye: THREE.Vector3,
    surface: ((ray: THREE.Ray) => THREE.Vector3 | null) | undefined, sceneSurfaces: boolean): THREE.Vector3 | null {
    let on = p.world;
    if (!on) {
      on = interactor.surfaceUnder(p.ray) ?? (p.target ? p.hit : null);
      // Only raycast designated UI surfaces, never arbitrary scene models or the tracked hands.
      let root: THREE.Object3D = this;
      while (root.parent) root = root.parent;
      const panes: THREE.Object3D[] = [];
      if (sceneSurfaces) root.traverseVisible(object => { if (object.userData.cursorSurface === true) panes.push(object); });
      const origin = p.ray.origin;
      for (const hit of [surface?.(p.ray), nearestSurface(p.ray, panes)]) {
        if (hit && (!on || hit.distanceToSquared(origin) < on.distanceToSquared(origin))) on = hit;
      }
    }
    if (!on) return glassPoint(p.ray, panel);
    return ARROW_HOVER_OFFSET ? on.clone().add(eye.clone().sub(on).normalize().multiplyScalar(ARROW_HOVER_OFFSET * panel.scale)) : on.clone();
  }

  private placeArrow(at: THREE.Vector3, panel: PanelFrame, nowMs: number): void {
    this.visible = true;
    this.position.copy(at);
    // Parallel to the panel, not billboarded: the arrow lies on the glass like the pointer it replaces.
    this.quaternion.copy(panel.quaternion);
    const t = Math.min(1, Math.max(0, (nowMs - this.pulseAt) / PULSE_MS));
    const pulse = 0.8 + 0.2 * (1 - (1 - t) * (1 - t));  // 0.8 -> 1, ease-out
    this.scale.setScalar(this.arrowHeight * (ARROW_TEXTURE_SIZE / ARROW_PIXEL_HEIGHT) * this._scale * panel.scale * pulse);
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
