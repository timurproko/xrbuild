// GuideBar: the instruction bar docked at the bottom centre of an app's stage. A slim pill of the kit's one glass, the
// Board's own surface (frosted, blurred and tinted in Glass, the slate panel in Classic), holding a gesture icon, the
// instruction line with an optional small spaced uppercase eyebrow above it ("CLEAR" / "Wipe the molecules away", or the
// sentence alone), an optional progress channel beneath the text, an optional chevron that opens a short detail
// sheet above it and an optional Next button. Next and the chevron are the kit's round Buttons (press depth, feedback,
// hands and mouse); the bar itself takes input so nothing behind it reacts, and a press on it opens the detail. Every
// part is a three.js object, so both eyes of a 3D display draw it.
import * as THREE from 'three';
import { Check, ChevronRight, ChevronUp, type IconNode } from 'lucide';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { withFrost, type Frost } from './frost.ts';
import { GlassEdge } from './glass-edge.ts';
import { GuideOverlay } from './guide-overlay.ts';
import { Icon } from './icon.ts';
import { onKitFontChange } from './kit-font.ts';
import { Label } from './label.ts';
import { createMeter, EDGE_H, type GuideProgressStyle, type Meter } from './guide-progress.ts';
import { GestureHand, gestureHandModel, type GestureName } from './gesture-hand.ts';
import { GESTURE_ICONS } from './gesture-icons.ts';
import { VisualResources } from './resources.ts';
import { play } from './sound.ts';
import { COLORS, ROUND_ICON_SIZE, approach, material, roundedBox } from './theme.ts';
import { shadowPlate } from './theme-shaders.ts';
import { defaultTheme, replaceStyledGeometry, setVisualComposition, styleMesh, type ThemeOptions, type UiKitThemeSelection } from './visual-theme.ts';

export interface GuideContent {
  /** the eyebrow: a short verb or label above the line ('Clear'), drawn small, spaced and uppercase; omit for one line */
  label?: string;
  /** the instruction line ('Wipe the molecules away', or a whole sentence when there is no eyebrow) */
  text: string;
  /** a line icon for the gesture (GESTURE_ICONS, or any Lucide icon); null or omitted: no icon */
  icon?: IconNode | null;
  /** a short text the chevron opens above the bar ('\n' starts a new line; long lines wrap); omit for no chevron */
  detail?: string;
  /** an animated 3D hand showing this gesture in the icon slot, once the app's model has loaded (gesture-hand.ts);
   * until then, or without a model, `icon` (default the gesture's line icon) shows */
  gesture?: GestureName;
}

export interface GuideBarOptions extends GuideContent, ThemeOptions {
  /** Minimum width, metres (default 0.24). The bar grows equally at both ends up to 0.6 before scaling long text. */
  width?: number;
  /** how far in front of its own position the bar floats, metres (default 0.02) */
  lift?: number;
  /** show the round Next button at the right (emits 'next') */
  next?: boolean;
  /** 0..1 fills the progress channel from the left; null or omitted: no progress */
  progress?: number | null;
  /** Draw over scene geometry in each eye (default true); false uses normal depth occlusion. */
  overlay?: boolean;
  /** start shown (default false: call show()) */
  shown?: boolean;
  /** the glass's frost in glass themes (frost.ts); default the kit's */
  frost?: Frost;
  /** how progress shows: 'edge' (default) a capsule under the instruction, 'ring' around the icon, 'wash' a fill behind the text */
  progressStyle?: GuideProgressStyle;
  /** the GestureHand model for `gesture` (default the kit's, setGestureHandModel) */
  handModel?: string | null;
  /**
   * 'light' (default) uses the welcome card's tint; 'dark' uses clear glass with light ink.
   */
  tone?: GuideBarTone;
  /** play the kit's 'on' sound when progress reaches 100% (default false: the app's own sound marks the moment) */
  completeSound?: boolean;
  /** Seconds to show the settled check before automatic exit and `complete` (default 1.2; zero skips the hold). */
  completeHold?: number;
}
export type GuideBarTone = 'light' | 'dark';
/** Welcome glass: the Board tint, without an extra lighting layer. */
export const GUIDE_LIGHT_TONE = Object.freeze({ tint: '#e4f5ff', ink: '#18212d', muted: '#4e5868', eyebrowMix: 0.48 });

/** Bar height: a slim pill, a sixth of its default width; the ends are fully round. */
export const GUIDE_BAR_HEIGHT = 0.04;
/** Type: a small, spaced, uppercase eyebrow in the accent over a clearly larger semibold line in the theme's ink. */
export const GUIDE_TYPE = Object.freeze({ label: 0.0052, labelTracking: 0.14, labelWeight: 600, text: 0.0083, textWeight: 600 });

const H = GUIDE_BAR_HEIGHT, R = H / 2, MIN_W = 0.24, MAX_W = 0.6;
/** The glass slab's depth (the Board's 6 mm) and where text and the progress channel sit on its face. */
const DEPTH = 0.006, FACE = DEPTH + 0.0015;
const CHECK_FADE = 0.2, METER_GAP = 0.004, LABEL_GAP = 0.002;
const WELL_SIZE = H - 0.008, WELL_INSET = 0.022;
/** Next: the kit's round Button at 56% (28 mm), concentric with the bar's right end; the chevron at 44% (22 mm). */
const NEXT_SCALE = 0.56, CHEVRON_SCALE = 0.44, ROUND = 0.05, GAP = 0.006;
const DETAIL_SIZE = 0.0082, DETAIL_GAP = 0.006, DETAIL_PAD = 0.014, DETAIL_RADIUS = 0.014;

/** Breaks `text` into lines no wider than `width` metres at `size` (font size in metres); '\n' always breaks. */
export function wrapText(text: string, width: number, size: number, family = 'system-ui, sans-serif', weight = 400): string[] {
  const ctx = document.createElement('canvas').getContext('2d')!, px = 64;
  ctx.font = `${weight} ${px}px ${family}`;
  const fits = (line: string) => ctx.measureText(line).width * (size / px) <= width;
  const out: string[] = [];
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (line && !fits(next)) { out.push(line); line = word; } else line = next;
    }
    out.push(line);
  }
  return out;
}

/** The width of one line of text, metres (with `tracking` in ems between letters). */
function textWidth(text: string, size: number, weight: number, family: string, tracking = 0): number {
  const ctx = document.createElement('canvas').getContext('2d')!, px = 64;
  ctx.font = `${weight} ${px}px ${family}`;
  return (ctx.measureText(text).width + tracking * px * Math.max(0, [...text].length - 1)) * (size / px);
}

/** A slab of the Board's glass, `w` x `h`, the Board's 6 mm deep. */
function glassSlab(w: number, h: number, radius: number, frost: Frost | undefined): THREE.Mesh {
  return styleMesh(new THREE.Mesh(roundedBox(w, h, DEPTH, radius), withFrost(material('#1c222b', { roughness: 0.72, metalness: 0.03 }), frost)), 'board', { shape: 'box', args: [w, h, DEPTH, radius] });
}

/** Mixes two colours in sRGB (as a designer mixes them), not in linear light, which washes a mix out. */
function mixSrgb(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a).convertLinearToSRGB(), cb = new THREE.Color(b).convertLinearToSRGB();
  return `#${ca.lerp(cb, t).convertSRGBToLinear().getHexString()}`;
}
const kitAccent = (accent: string) => (accent.toLowerCase() === '#ffffff' ? COLORS.accent : accent);
/** The eyebrow's colour: the accent lifted toward white, so small text keeps contrast on the tinted glass. */
export const eyebrowInk = (accent: string) => mixSrgb(kitAccent(accent), '#ffffff', 0.35);
/** On the light tone the eyebrow is the accent deepened a little toward the ink, so it holds contrast on pale glass. */
const eyebrowInkLight = (accent: string) => mixSrgb(kitAccent(accent), GUIDE_LIGHT_TONE.ink, GUIDE_LIGHT_TONE.eyebrowMix);
function toneGlass(mesh: THREE.Mesh, light: boolean): void {
  if (light) (mesh.material as THREE.MeshPhysicalMaterial).color.set(GUIDE_LIGHT_TONE.tint);
}

function guideShadow(width: number): THREE.BufferGeometry {
  const plate = shadowPlate(width, H, R, 0.008, -0.0005, -0.0015);
  const alpha = plate.getAttribute('glow');
  const colors = new THREE.Float32BufferAttribute(new Float32Array(alpha.count * 4).fill(1), 4);
  for (let i = 0; i < alpha.count; i++) colors.setW(i, alpha.getX(i));
  plate.setAttribute('color', colors);
  return plate;
}

export class GuideBar extends Control {
  private span: number;
  get width(): number { return this.span; }
  readonly lift: number;
  /** the kit's round Next button in the bar's right end; emits the bar's 'next' */
  readonly nextButton: Button;
  /** the kit's round chevron button that opens the detail */
  readonly chevronButton: Button;
  isShown = false;
  expanded = false;
  private content: GuideContent;
  private pending: GuideContent | null = null;
  private readonly frost?: Frost;
  private readonly sheet = new THREE.Group();
  private readonly pane: THREE.Mesh;
  private readonly overlay?: GuideOverlay;
  private readonly edge: GlassEdge;
  private readonly shadow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly icon: Icon;
  private readonly verb: Label;
  private readonly sentence: Label;
  private readonly textGroup = new THREE.Group();
  private released = false;
  private readonly offFont: () => void;
  private readonly offButtons: (() => void)[];
  /** the progress meter (guide-progress.ts) and the room the text has up to the controls */
  private readonly meter: Meter;
  readonly progressStyle: GuideProgressStyle;
  /** the check that replaces the gesture icon once progress reaches 100% */
  private readonly check: Icon;
  private completed = false;
  private hideRequested = false;
  private checkTime = 0;
  private modelOpacity = 0;
  /** the animated hand for content with a `gesture`, made on first use */
  private hand: GestureHand | null = null;
  private readonly handModel?: string | null;
  readonly tone: GuideBarTone;
  /** whether reaching 100% plays the kit's 'on' sound (option `completeSound`, default false) */
  readonly completeSound: boolean;
  readonly completeHold: number;
  private pulse = 0;
  private done = 0;
  private readonly detailSheet = new THREE.Group();
  /** the detail's pane and text with their own visuals, rebuilt when the detail text changes */
  private detail: { text: string; pane: THREE.Mesh; body: Label; visuals: VisualResources } | null = null;
  private readonly blocker: PokeTarget;
  private readonly hasNext: boolean;
  private progress: number | null;
  private shownProgress = 0;
  private shown = 0;
  private textShown = 1;
  private open = 0;

  constructor(options: GuideBarOptions) {
    super(options.label ?? options.text, 0);
    this.title.visible = this.status.visible = false;  // the bar shows its own text
    this.lift = options.lift ?? 0.02;
    this.hasNext = !!options.next;
    this.frost = options.frost;
    this.progress = options.progress === undefined || options.progress === null ? null : THREE.MathUtils.clamp(options.progress, 0, 1);
    this.shownProgress = this.progress ?? 0;
    this.content = { label: options.label, text: options.text, icon: options.icon ?? null, detail: options.detail, gesture: options.gesture };
    this.handModel = options.handModel;
    this.tone = options.tone ?? 'light';
    this.completeSound = !!options.completeSound;
    this.completeHold = Number.isFinite(options.completeHold) ? Math.max(0, options.completeHold!) : 1.2;
    const w = this.span = measureGuide(this.content, this.progress, this.hasNext, options.width ?? MIN_W).width;
    this.pane = glassSlab(w, H, R, this.frost);
    if (options.overlay !== false) this.overlay = new GuideOverlay(this.pane);
    this.edge = new GlassEdge({ width: w, height: H, radius: R });
    this.edge.position.z = DEPTH + 0.0005;
    // The kit's contact shadow, with vertex alpha so the sheet's fade also fades its shadow.
    this.shadow = new THREE.Mesh(guideShadow(w), new THREE.MeshBasicMaterial({ color: COLORS.well, vertexColors: true, transparent: true, depthWrite: false }));
    this.sheet.add(this.shadow, this.edge);
    // Tint a white stroke once, rather than multiplying the theme's button ink by the bar's ink.
    const iconStyle = { size: ROUND_ICON_SIZE, color: 'white' };
    this.icon = new Icon(this.content.icon ?? [], iconStyle);
    this.icon.position.set(-w / 2 + WELL_INSET, 0, FACE);
    this.verb = new Label(this.content.label ?? '', { size: GUIDE_TYPE.label, weight: GUIDE_TYPE.labelWeight, tracking: GUIDE_TYPE.labelTracking, uppercase: true, align: 'left', color: eyebrowInk(COLORS.accent) });
    this.sentence = new Label(this.content.text, { size: GUIDE_TYPE.text, weight: GUIDE_TYPE.textWeight, align: 'center' });
    this.textGroup.add(this.verb, this.sentence);
    this.textGroup.position.z = FACE;
    // Right: Next concentric with the bar's right end, the chevron before it: the kit's round Buttons, scaled down.
    this.nextButton = new Button({ title: '', shape: 'round', text: '', icon: ChevronRight });
    this.chevronButton = new Button({ title: '', shape: 'round', text: '', icon: ChevronUp });
    for (const button of [this.nextButton, this.chevronButton]) { button.title.visible = button.status.visible = false; setVisualComposition(button, { transparent: true }); }
    this.nextButton.scale.setScalar(NEXT_SCALE); this.chevronButton.scale.setScalar(CHEVRON_SCALE);
    const nextX = w / 2 - R;
    this.nextButton.position.set(nextX, 0, DEPTH);
    this.chevronButton.position.set(this.hasNext ? nextX - (ROUND * NEXT_SCALE + ROUND * CHEVRON_SCALE) / 2 - GAP : nextX, 0, DEPTH);
    this.check = new Icon(Check, iconStyle);
    this.check.position.copy(this.icon.position);
    this.check.visible = false;
    this.sheet.add(this.pane, this.icon, this.check, this.textGroup, this.chevronButton, this.nextButton, this.detailSheet);
    this.sheet.position.z = this.lift;
    this.add(this.sheet);
    // The bar's glass takes fingers and the mouse, so nothing behind it reacts through it; a press opens the detail.
    this.blocker = this.target(new PokeTarget(this.sheet, { inside: (x, y) => Math.abs(x) < this.width / 2 && Math.abs(y) < H / 2, top: DEPTH, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.listen(this.blocker, (e) => { if (e.type === 'start' && this.content.detail) this.toggle(sourceOf(e.source)); });
    this.offButtons = [
      this.nextButton.subscribe('click', (e) => this.emit('next', { source: e.source })),
      this.chevronButton.subscribe('click', (e) => this.toggle(e.source as InputSource)),
    ];
    // Everything built here, the hidden base labels and the buttons included, is themed with the bar and released once
    // with it (as GlassCard does); the rebuilt detail has its own visuals.
    this.visuals.capture(this);
    // Progress (guide-progress.ts): added after the capture, because the meter reshapes its own geometry and releases it.
    this.progressStyle = options.progressStyle ?? 'edge';
    this.meter = createMeter(this.progressStyle, { width: w, height: H, iconX: this.icon.position.x });
    this.meter.root.position.z += FACE;
    this.sheet.add(this.meter.root);
    this.layout();
    // The lines were measured with the face the page had then; measure and wrap again once the real face arrives.
    this.offFont = onKitFontChange(() => { this.disposeDetail(); this.layout(); });
    this.isShown = !!options.shown;
    this.shown = this.isShown ? 1 : 0;
    this.visible = this.isShown;
    this.syncTargets();
    if (options.theme) this.setTheme(options.theme);
    this.refreshTheme();
  }

  /** The content on show (or about to show, while the bar is changing text). */
  get current(): GuideContent { return this.pending ?? this.content; }

  /** Releases everything once; a second call does nothing. */
  override dispose(): void {
    if (this.released) return;
    this.released = true;
    this.offFont();
    for (const off of this.offButtons) off();
    this.disposeDetail();
    this.overlay?.dispose();
    this.hand?.dispose(); this.hand = null;
    for (const resource of this.meter.owned) resource.dispose();
    this.meter.owned.clear();
    super.dispose();
    this.nextButton.dispose(); this.chevronButton.dispose();
  }

  attach(object: THREE.Object3D): this;
  attach(interactor: Interactor): this;
  override attach(target: THREE.Object3D | Interactor): this {
    if ('isObject3D' in target) return super.attach(target);
    super.attach(target);
    this.nextButton.attach(target); this.chevronButton.attach(target);
    return this;
  }

  detach(): void { super.detach(); this.nextButton.detach(); this.chevronButton.detach(); }

  setEnabled(v: boolean): void { super.setEnabled(v); this.syncTargets(); }

  override setTheme(selection: UiKitThemeSelection): void {
    this.detail?.visuals.setTheme(selection);
    super.setTheme(selection);  // refresh the tone after both pane materials have been replaced
  }

  /** Slides the bar up into place. */
  show(): void {
    if (this.isShown || this.completed || this.released) return;
    this.isShown = true; this.visible = true; this.syncTargets(); this.emit('open', {});
  }
  /** Stop taking input immediately, but never cut short an in-flight completion. */
  hide(): void {
    if (!this.isShown || this.hideRequested) return;
    this.expanded = false;
    if (this.progress === 1 && !this.completed) {
      this.hideRequested = true;
      this.syncTargets();
    } else this.exit();
  }

  private exit(): void {
    this.hideRequested = this.isShown = this.expanded = false;
    this.syncTargets();
    this.emit('close', {});
  }

  /**
   * New instruction: the current text fades out and the new one fades in (an unchanged content does nothing). The
   * detail closes when the instruction changes. `progress` is kept; set it with setProgress.
   */
  setContent(content: GuideContent): void {
    const next = { label: content.label, text: content.text, icon: content.icon ?? null, detail: content.detail, gesture: content.gesture };
    const same = (a: GuideContent) => a.label === next.label && a.text === next.text && a.icon === next.icon && a.detail === next.detail && a.gesture === next.gesture;
    if (same(this.current)) return;
    if (!this.isShown || this.shown < 0.02) { this.content = next; this.pending = null; this.layout(); return; }
    this.pending = next;
    if (this.expanded && next.detail !== this.content.detail) this.expanded = false;
  }

  /** 0..1 fills the progress channel from the left (eased); null hides it. */
  setProgress(value: number | null): void {
    const had = this.progress !== null;
    this.progress = value === null ? null : THREE.MathUtils.clamp(value, 0, 1);
    if (this.progress !== 1) {
      this.completed = false; this.checkTime = 0;
      if (this.hideRequested) this.exit();
    }
    if (had !== (this.progress !== null)) this.layout();
  }
  get progressValue(): number | null { return this.progress; }

  /** Opens or closes the detail sheet (when the content has a detail). */
  toggle(source: InputSource | 'code' = 'code'): void {
    if (!this.content.detail) return;
    this.expanded = !this.expanded;
    if (source !== 'code') play(this.expanded ? 'on' : 'off');
    this.emit('change', { expanded: this.expanded, source });
  }

  update(dt: number): void {
    if (this.released) return;
    this.overlay?.beginFrame();
    // Enter and exit: a short rise and fade (about 250 ms); no scaling.
    this.shown = approach(this.shown, this.isShown ? 1 : 0, dt, 14);
    if (!this.isShown && this.shown < 0.02) this.visible = false;
    const s = this.shown, dim = this.enabled ? 1 : 0.45;
    this.sheet.position.set(0, -(1 - s) * 0.012, this.lift);
    setVisualComposition(this.pane, { opacity: s, transparent: !!this.overlay || s < 0.999 });
    this.edge.opacity = s;
    this.shadow.material.opacity = 0.24 * s;
    // Fade the old text out before replacing it in the same column.
    if (this.pending) {
      this.textShown = approach(this.textShown, 0, dt, 20);
      if (this.textShown < 0.03) { this.content = this.pending; this.pending = null; this.layout(); this.textShown = 0; }
    } else this.textShown = approach(this.textShown, 1, dt, 16);
    const t = this.textShown;
    for (const label of [this.verb, this.sentence]) label.opacity = t * s * dim;
    for (const button of [this.nextButton, this.chevronButton]) { if (s < 0.999) setVisualComposition(button, { opacity: s, transparent: true }); button.update(dt); }
    // Count only time spent with a settled fill and visible sheet. The check stays up during the exit.
    const known = this.progress !== null;
    this.meter.root.visible = known && s > 0.02;
    if (known) {
      this.shownProgress = approach(this.shownProgress, this.progress!, dt, 12);
      if (this.progress === 1 && this.shownProgress >= 0.995 && this.isShown && s >= 0.99) {
        this.shownProgress = 1;
        if (this.checkTime === 0 && dt > 0) { this.pulse = 1; if (this.completeSound) play('on'); }
        // Always render the settled check before counting the dwell, even after a slow frame.
        this.checkTime = this.checkTime < CHECK_FADE ? Math.min(CHECK_FADE, this.checkTime + dt) : this.checkTime + dt;
        this.done = THREE.MathUtils.smoothstep(this.checkTime, 0, CHECK_FADE);
      } else if (!this.completed) this.done = approach(this.done, 0, dt);
      this.pulse = Math.max(0, this.pulse - dt * 3);
      this.meter.update({ value: this.shownProgress, pulse: this.pulse, done: this.done, opacity: s * dim });
    } else { this.done = 0; this.pulse = 0; this.shownProgress = 0; }
    // The hand replaces the line icon once its model has loaded; it animates only while the bar shows.
    // A model arriving during the line check's hold must not replace it until replay.
    const handShown = !!this.hand?.visible && this.hand.ready && (this.checkTime === 0 || this.modelOpacity > 0);
    if (handShown && this.modelOpacity === 0) this.overlay?.prepare(this.hand!);
    this.modelOpacity = handShown ? Math.min(1, this.modelOpacity + dt / CHECK_FADE) : 0;
    const blend = THREE.MathUtils.smoothstep(this.modelOpacity, 0, 1);
    const gestureOpacity = t * s * dim * (1 - this.done);
    if (this.hand) {
      this.hand.setCompletion(handShown ? this.done : 0);
      this.hand.opacity = (gestureOpacity + s * dim * this.done) * blend;
      if (handShown && this.done < 1 && s > 0.02) this.hand.update(dt);
    }
    setIconOpacity(this.icon, gestureOpacity * (1 - blend));
    this.check.visible = this.done > 0.001 && blend < 1;
    setIconOpacity(this.check, s * dim * this.done * (1 - blend));
    // Detail: rises out of the bar.
    this.open = approach(this.open, this.expanded && this.isShown ? 1 : 0, dt, 14);
    this.detailSheet.visible = this.open > 0.02;
    this.detailSheet.position.y = -(1 - this.open) * 0.006;
    if (this.detail) { setVisualComposition(this.detail.pane, { opacity: this.open * s, transparent: !!this.overlay || this.open * s < 0.999 }); this.detail.body.opacity = this.open * s; }
    this.chevronButton.rotation.z = Math.PI * this.open;
    if (!this.completed && this.checkTime >= CHECK_FADE + this.completeHold) {
      this.completed = true;
      this.exit();
      this.emit('complete', {});
    }
  }

  /** The light tone applies in glass themes (transmitting panels); solid themes keep the Board's own surface. */
  private lightTone(): boolean {
    const m = this.pane?.material as THREE.MeshPhysicalMaterial | undefined;
    return this.tone === 'light' && this.theme.id === 'glass' && !!m?.isMeshPhysicalMaterial;
  }

  protected refreshTheme(): void {
    // Text in the theme's ink; the eyebrow and the progress fill in its accent, the track in its muted colour.
    if (!this.meter) return;  // the base class themes before the bar is built
    const light = this.lightTone();
    const accent = kitAccent(this.theme.colors.accent), ink = light ? GUIDE_LIGHT_TONE.ink : this.theme.typography.color;
    toneGlass(this.pane, light);
    if (this.detail) toneGlass(this.detail.pane, light);
    this.edge.visible = this.shadow.visible = this.theme.id === 'glass';
    this.edge.material.uniforms.halfSize.value.x = this.width / 2;
    this.verb.set(this.verb.value, light ? eyebrowInkLight(accent) : eyebrowInk(accent));
    this.sentence.set(this.sentence.value, ink);
    this.icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) m.color.set(ink); });
    this.check.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) m.color.set(light ? eyebrowInkLight(accent) : accent); });
    this.meter.setColors(accent, light ? GUIDE_LIGHT_TONE.muted : this.theme.colors.muted);
    this.hand?.setColor(accent);
    this.hand?.setLightSurface(light);
    if (this.detail) this.detail.body.set(this.detail.body.value, ink);
    this.overlay?.prepare(this.sheet);
    if (light && this.overlay) {
      this.overlay.contrast(this.sentence, COLORS.text);
      this.overlay.contrast(this.verb, eyebrowInk(accent));
      this.overlay.contrast(this.icon, COLORS.text);
      this.overlay.contrast(this.check, eyebrowInk(accent));
      if (this.detail) this.overlay.contrast(this.detail.body, COLORS.text);
      if (this.meter.layoutColumn) this.overlay.contrast(this.meter.root.children[0], COLORS.text);
    }
    this.fade(0);
  }

  /** Grow about the existing origin. Keep the end controls and hit area attached to the new outline. */
  private widen(width: number): void {
    const shift = (width - this.width) / 2;
    this.span = width;
    replaceStyledGeometry(this.pane, { shape: 'box', args: [width, H, DEPTH, R] }, this.theme);
    replaceStyledGeometry(this.edge, { shape: 'plane', args: [width, H] }, this.theme);
    this.edge.material.uniforms.halfSize.value.x = width / 2;
    const shadow = guideShadow(width);
    this.visuals.replace(this.shadow.geometry, shadow);
    this.shadow.geometry = shadow;
    this.icon.position.x = this.check.position.x = -width / 2 + WELL_INSET;
    if (this.hand) this.hand.position.x = this.icon.position.x;
    this.nextButton.position.x += shift;
    this.chevronButton.position.x += shift;
    this.meter.resize?.({ width, height: H, iconX: this.icon.position.x });
    this.disposeDetail();
  }

  /** Places the text, icon, chevron and detail for the current content. */
  private layout(): void {
    const c = this.content;
    const { width: w, room, eyebrow, instruction, scale } = measureGuide(c, this.progress, this.hasNext, this.width);
    if (w > this.width) this.widen(w);
    const icon = c.icon?.length ? c.icon : c.gesture ? GESTURE_ICONS[c.gesture] : null, hasIcon = !!icon;
    this.icon.visible = hasIcon;
    if (icon) this.icon.set(icon);
    // A gesture: the animated hand in the icon slot (the line icon shows until its model has loaded, or without one).
    const model = this.handModel === undefined ? gestureHandModel() : this.handModel;
    if (c.gesture && model && !this.hand) {
      this.hand = new GestureHand({ gesture: c.gesture, model: this.handModel, size: WELL_SIZE, lens: 'inset', color: kitAccent(this.theme.colors.accent) });
      this.hand.position.copy(this.icon.position);
      this.hand.setLightSurface(this.lightTone());
      this.sheet.add(this.hand);
    }
    if (this.hand) { this.hand.visible = !!c.gesture; if (c.gesture) this.hand.setGesture(c.gesture); }
    this.verb.visible = !!c.label;
    this.verb.set(c.label ?? '');
    this.sentence.set(c.text);
    // Leave the text group at x = 0, the midpoint of the entire pill.
    this.textGroup.scale.setScalar(scale);
    // Tracked letters are drawn from the left, unlike the centred sentence.
    this.verb.position.x = -eyebrow / 2;
    // Centre the stack by visible ink (caps are about three quarters of an em), not canvas line boxes.
    const line = GUIDE_TYPE.text, caps = GUIDE_TYPE.label * 0.75;
    const above = c.label ? caps + LABEL_GAP : 0;
    const below = this.progress !== null && this.meter.layoutColumn ? METER_GAP + EDGE_H : 0;
    const height = (above + line) * scale + below;
    // The ink's optical centre lies just below the middle baseline in the kit face.
    const optical = line * scale * 0.1;
    this.sentence.position.y = -above / 2;
    this.verb.position.y = (line + LABEL_GAP) / 2;
    this.textGroup.position.y = below / 2 + optical;
    const halfTrack = Math.min(room, Math.max(EDGE_H * 5, instruction * scale * 0.5)) / 2;
    this.meter.layoutColumn?.(-halfTrack, halfTrack, (EDGE_H - height) / 2 + optical);
    this.chevronButton.visible = !!c.detail;
    this.syncTargets();
    // The detail sheet: wrapped to the bar's width, its height from its lines; rebuilt only when its text changes.
    if (this.detail?.text === c.detail) return;
    this.disposeDetail();
    if (!c.detail) return;
    const lines = wrapText(c.detail, w - 2 * DETAIL_PAD, DETAIL_SIZE, this.theme.typography.family);
    const h = Math.max(0.032, lines.length * DETAIL_SIZE * 1.4 + 2 * DETAIL_PAD);
    const pane = glassSlab(w, h, DETAIL_RADIUS, this.frost);
    const body = new Label(lines.join('\n'), { size: DETAIL_SIZE, weight: 400, align: 'left', lineHeight: 1.4, color: this.lightTone() ? GUIDE_LIGHT_TONE.ink : this.theme.typography.color });
    body.position.set(-w / 2 + DETAIL_PAD, 0, FACE);
    const group = new THREE.Group(); group.position.y = H / 2 + DETAIL_GAP + h / 2;
    group.add(pane, body);
    this.detailSheet.add(group);
    const visuals = new VisualResources();
    visuals.capture(group);
    if (this.theme !== defaultTheme) visuals.setTheme(this.theme);
    toneGlass(pane, this.lightTone());
    this.overlay?.prepare(group);
    if (this.lightTone()) this.overlay?.contrast(body, COLORS.text);
    this.detail = { text: c.detail, pane, body, visuals };
  }

  private disposeDetail(): void {
    if (!this.detail) return;
    this.detail.visuals.dispose(); this.detail.body.dispose();
    this.detailSheet.clear();
    this.detail = null;
  }

  private syncTargets(): void {
    const live = this.enabled && this.isShown && !this.hideRequested;
    this.blocker.enabled = live;
    this.nextButton.visible = this.hasNext;
    this.nextButton.setEnabled(live && this.hasNext);
    this.chevronButton.setEnabled(live && !!this.current.detail);
  }
}

/** Mirror the larger end reservation so neither the well nor the buttons can shift the stack. */
function measureGuide(c: GuideContent, progress: number | null, next: boolean, minimum: number) {
  const family = defaultTheme.typography.family;
  const eyebrow = c.label ? textWidth(c.label.toUpperCase(), GUIDE_TYPE.label, GUIDE_TYPE.labelWeight, family, GUIDE_TYPE.labelTracking) : 0;
  const instruction = textWidth(c.text, GUIDE_TYPE.text, GUIDE_TYPE.textWeight, family);
  const left = c.icon?.length || c.gesture || progress !== null ? WELL_INSET + WELL_SIZE / 2 : R;
  const right = R + (next ? ROUND * NEXT_SCALE / 2 : 0) + (c.detail ? (next ? GAP + ROUND * CHEVRON_SCALE : ROUND * CHEVRON_SCALE / 2) : 0);
  const ends = 2 * (Math.max(left, right) + GAP), need = Math.max(eyebrow, instruction);
  const width = Math.max(minimum, Math.min(MAX_W, ends + need)), room = width - ends;
  return { width, room, eyebrow, instruction, scale: need > room ? room / need : 1 };
}

function setIconOpacity(icon: Icon, opacity: number): void {
  icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) { m.transparent = true; m.opacity = opacity; } });
}
