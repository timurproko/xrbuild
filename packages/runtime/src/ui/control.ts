// Base of every control: a group placed in the scene with a title and a status line under it,
// an enabled flag (Interactable), events, and its interaction targets. Hands and the mouse both
// come through the SDK's interaction core: a control registers targets (poke, pinch, volume) in
// its own frame and reads their state each frame; it has no hand code of its own.
import * as THREE from 'three';
import { isHandId, isRaySource, PokeTarget, type AnyTarget, type EventSource, type Interactor } from '../index.ts';
import { Label } from './label.ts';
import { COLORS } from './theme.ts';
import { VisualResources } from './resources.ts';
import { HighlightRing, type BodyBounds } from './highlight.ts';
import { defaultTheme, registerVisualStyle, resolveUiKitTheme, styleMesh, type UiKitThemeSelection } from './visual-theme.ts';

/** Disabled look: colours move this far toward the tint; opacity stays (nothing goes see-through). */
const DISABLED_STRENGTH = 0.35;
const DISABLED_TINT = new THREE.Color('#5a606b');

export type Listener = (detail: Record<string, unknown>) => void;
/** Where an input event came from. */
export type InputSource = 'hand' | 'mouse' | 'controller' | 'hand-ray';
/** Where an event came from: a hand's touch (any mode), the mouse, a controller's ray or a hand's ray. */
export const sourceOf = (s: EventSource): InputSource => (isRaySource(s) ? s : 'hand');

export abstract class Control extends THREE.Group {
  enabled = true;
  protected theme = defaultTheme;
  get themeId(): string { return this.theme.id; }

  setTheme(selection: UiKitThemeSelection): void {
    if (resolveUiKitTheme(selection) === this.theme) return;
    this.visuals.setTheme(selection);
  }
  protected refreshTheme(): void { this.fade(0); }
  readonly title: Label;
  readonly status: Label;
  protected readonly targets: AnyTarget[] = [];
  protected interactor: Interactor | null = null;
  private readonly listeners = new Map<string, Set<Listener>>();
  /** 1 at full strength; DISABLED_STRENGTH of each colour is left when disabled */
  private dim = 1;
  protected readonly visuals = new VisualResources();
  private readonly targetSubscriptions: (() => void)[] = [];
  private voiceRing: HighlightRing | null = null;
  private layout: 'below' | 'above' = 'below';
  private belowY: number;
  private disposed = false;

  constructor(title: string, labelY: number) {
    super();
    this.belowY = labelY;
    this.userData.control = this;
    this.userData.ambientOcclusion = false;
    registerVisualStyle(this, { prepare: theme => ({ commit: () => { this.theme = theme; }, discard() {}, refresh: () => this.refreshTheme() }) });
    this.title = new Label(title, { size: 0.0085, weight: 700 });
    this.title.position.set(0, labelY, 0.001);
    this.status = new Label('', { size: 0.0068, weight: 500, tone: 'muted' });
    this.status.position.set(0, labelY - 0.0115, 0.001);
    this.add(this.title, this.status);
  }

  /** Places the title (and the status under it) this far below the control's centre, so a row can share one title line. */
  setTitleOffset(offset: number): void {
    this.belowY = -offset;
    if (this.layout === 'below') { this.title.position.y = -offset; this.status.position.y = -offset - 0.0115; }
  }

  /** Where the title sits: under the control (default), or above its left edge with the status line (its value) above the right edge. */
  get titleLayout(): 'below' | 'above' { return this.layout; }
  setTitleLayout(layout: 'below' | 'above'): void {
    if (layout === this.layout) return;
    if (layout === 'below') {
      this.layout = layout;
      this.title.setAlign('center'); this.status.setAlign('center');
      this.title.position.set(0, this.belowY, 0.001); this.status.position.set(0, this.belowY - 0.0115, 0.001);
      this.titleLayoutChanged();
      return;
    }
    const body = this.bodyBounds();
    if (!body) return;
    this.layout = layout;
    this.title.setAlign('left'); this.status.setAlign('right');
    this.title.position.set(body.minX, body.maxY + 0.0115, 0.001);
    this.status.position.set(body.maxX, body.maxY + 0.0115, 0.001);
    this.titleLayoutChanged();
  }

  /** Above the control the status sits beside the title, so a control says only its value there (Gold, 5 of 10); a control with a longer status line redraws it here. */
  protected titleLayoutChanged(): void {}

  /** Voice (or anything else that is not a hand) just changed this control: a ring is drawn around its body until this is turned off. */
  highlighted = false;
  get highlightRing(): HighlightRing | null { return this.voiceRing; }
  setHighlighted(on: boolean): void {
    this.highlighted = on;
    if (on && !this.voiceRing) {
      const body = this.bodyBounds();
      if (!body) return;
      this.voiceRing = new HighlightRing();
      this.add(this.voiceRing);
      this.voiceRing.fit(body, this.theme.colors.accent, (this.theme.colors as { selected?: string }).selected ?? this.theme.colors.accent);
    }
    this.voiceRing?.show(on);
  }

  /**
   * The body of the control in its own frame: everything visible except its title and status and what is marked
   * `userData.outsideBody`. Null when nothing is drawn.
   */
  protected bodyBounds(): BodyBounds | null {
    this.updateWorldMatrix(true, true);
    const inverse = this.matrixWorld.clone().invert(), box = new THREE.Box3(), part = new THREE.Box3(), matrix = new THREE.Matrix4();
    const visit = (object: THREE.Object3D) => {
      if (object === this.title || object === this.status || object.userData.outsideBody || !object.visible) return;
      const mesh = object as THREE.Mesh;
      if (mesh.isMesh && mesh.geometry) {
        if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
        if (mesh.geometry.boundingBox && !mesh.geometry.boundingBox.isEmpty()) box.union(part.copy(mesh.geometry.boundingBox).applyMatrix4(matrix.multiplyMatrices(inverse, mesh.matrixWorld)));
      }
      for (const child of object.children) visit(child);
    };
    for (const child of this.children) visit(child);
    return box.isEmpty() ? null : { minX: box.min.x, maxX: box.max.x, minY: box.min.y, maxY: box.max.y, maxZ: box.max.z };
  }

  /** Retains Group.attach for scene objects; an Interactor registers this control's targets. */
  attach(object: THREE.Object3D): this;
  attach(interactor: Interactor): this;
  override attach(target: THREE.Object3D | Interactor): this {
    if ('isObject3D' in target) return super.attach(target);
    if (this.disposed) throw new Error('Cannot attach a disposed control');
    if (this.interactor === target) return this;
    this.detach();
    this.interactor = target;
    for (const t of this.targets) target.add(t);
    this.interactorChanged();
    return this;
  }

  detach(): void {
    if (!this.interactor) return;
    for (const t of this.targets) this.interactor.remove(t);
    this.interactor = null;
    this.interactorChanged();
  }

  /** Called after the control is attached to an Interactor or detached from it. */
  protected interactorChanged(): void {}

  /** Adds a target of this control (registered at once when attached). */
  protected target<T extends AnyTarget>(t: T): T {
    this.targets.push(t);
    t.enabled = this.enabled;
    this.interactor?.add(t);
    return t;
  }

  /** The mouse points at one of the control's targets. */
  get mouseOver(): boolean {
    return this.targets.some((t) => t.state.mouseOver);
  }

  /** The mouse or a controller's ray points at one of the control's targets. */
  get pointedAt(): boolean {
    return this.targets.some((t) => t.state.mouseOver || t.state.rayOver);
  }

  on(type: string, fn: Listener): this {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(fn);
    return this;
  }

  off(type: string, fn: Listener): this {
    const listeners = this.listeners.get(type);
    listeners?.delete(fn);
    if (!listeners?.size) this.listeners.delete(type);
    return this;
  }

  subscribe(type: string, fn: Listener): () => void {
    this.on(type, fn);
    return () => { this.off(type, fn); };
  }

  protected listen(target: AnyTarget, fn: Parameters<AnyTarget['on']>[0]): void {
    this.targetSubscriptions.push(target.on(fn));
  }

  /** Final teardown; detach alone remains reversible. Consumer-added children are borrowed. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.listeners.clear();
    this.detach();
    this.cancel();
    for (const off of this.targetSubscriptions) off();
    this.targetSubscriptions.length = 0;
    this.voiceRing?.dispose(); this.voiceRing = null;
    this.visuals.dispose();
    this.removeFromParent();
  }

  protected emit(type: string, detail: Record<string, unknown> = {}): void {
    for (const fn of this.listeners.get(type) ?? []) fn(detail);
  }

  /** Per frame: read the targets, animate. Disabled controls still animate back to rest. */
  abstract update(dt: number): void;

  /** Disabled controls fade and ignore input; the core drops any press or grab in progress. */
  setEnabled(v: boolean): void {
    if (v === this.enabled) return;
    this.enabled = v;
    for (const t of this.targets) t.enabled = v;
    if (!v) this.cancel();
  }

  /** Called when the control is disabled (its captures are already released by the core). */
  protected cancel(): void {}

  /**
   * Fades the whole control toward its enabled/disabled look: disabled, every colour is greyed
   * toward DISABLED_TINT. Opacity is never touched (see-through handles over their tracks looked
   * odd, and an opaque material left transparent drops out of what glass shows behind it).
   * Call from update, after the control's own per-frame colours (hover, press): a colour other
   * than the one written here last is taken as the material's new own colour.
   */
  protected fade(dt: number): void {
    const target = this.enabled ? 1 : DISABLED_STRENGTH;
    if (this.dim === 1 && target === 1) return;
    this.dim += (target - this.dim) * (1 - Math.exp(-10 * dt));
    if (Math.abs(this.dim - target) < 0.002) this.dim = target;
    const lit = (this.dim - DISABLED_STRENGTH) / (1 - DISABLED_STRENGTH);
    this.traverse((o) => {
      const m = (o as THREE.Mesh).material as (THREE.Material & { color?: THREE.Color; emissiveIntensity?: number }) | undefined;
      if (!m?.color || o.userData.keepLook) return;
      const u = m.userData as { ownColor?: THREE.Color; fadedColor?: THREE.Color; ownIntensity?: number; fadedIntensity?: number };
      if (!u.ownColor || !u.fadedColor || !m.color.equals(u.fadedColor)) u.ownColor = (u.ownColor ?? new THREE.Color()).copy(m.color);
      m.color.copy(u.ownColor).lerp(DISABLED_TINT, 1 - this.dim);
      u.fadedColor = (u.fadedColor ?? new THREE.Color()).copy(m.color);
      // Lights go out: emission fades to nothing as the control fades to its disabled look.
      if (typeof m.emissiveIntensity === 'number') {
        if (u.ownIntensity === undefined || m.emissiveIntensity !== u.fadedIntensity) u.ownIntensity = m.emissiveIntensity;
        m.emissiveIntensity = u.ownIntensity * lit;
        u.fadedIntensity = m.emissiveIntensity;
      }
    });
  }
}

/** A held pinch survives this long reading as open (tracking drops a far or turned pinch for a moment), seconds. */
export const PINCH_RELEASE_GRACE = 0.15;
/** Handle pinches engage before the fingers reach the part: around a point this far in front of it, within this radius (metres). */
export const PINCH_REACH_AHEAD = 0.02, PINCH_RADIUS = 0.08;

/** The touch cursor: a ring on a surface under the hovering fingertip, tightening as it nears. */
export function touchCursor(): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const m = styleMesh(new THREE.Mesh(
    new THREE.RingGeometry(0.0042, 0.0056, 32),
    new THREE.MeshBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0, depthWrite: false }),
  ), 'touchCursor', { shape: 'ring', args: [0.0042, 0.0056, 32] }, {}, { opacity: true });
  m.userData.keepLook = true;
  m.raycast = () => {};
  m.renderOrder = 5;
  return m;
}

/** Places the touch cursor from a poke target's hover state (fingertip position and proximity). */
export function placeCursor(cursor: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, poke: PokeTarget, z: number, enabled: boolean): void {
  const s = poke.state;
  const p = enabled && (s.hovering || (s.held && isHandId(s.holder))) ? Math.max(s.proximity, s.held ? 1 : 0) : 0;
  cursor.visible = p > 0.01;
  cursor.position.set(s.cursor.x, s.cursor.y, z + 0.0004);
  cursor.scale.setScalar(2.2 - 1.2 * p);
  cursor.material.opacity = 0.25 + 0.75 * p;
}
