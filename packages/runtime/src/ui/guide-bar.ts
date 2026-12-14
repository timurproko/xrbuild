// GuideBar: the instruction bar docked at the bottom centre of an app's stage. A slim pill of the kit's one glass, the
// Board's own surface (frosted, blurred and tinted in Glass, the slate panel in Classic), holding a gesture icon, the
// instruction line with an optional small spaced uppercase eyebrow above it ("CLEAR" / "Wipe the molecules away", or the
// sentence alone), an optional progress channel along its lower edge, an optional chevron that opens a short detail
// sheet above it and an optional Next button. Next and the chevron are the kit's round Buttons (press depth, feedback,
// hands and mouse); the bar itself takes input so nothing behind it reacts, and a press on it opens the detail. Every
// part is a three.js object, so both eyes of a 3D display draw it.
import * as THREE from 'three';
import { Check, ChevronRight, ChevronUp, type IconNode } from 'lucide';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { withFrost, type Frost } from './frost.ts';
import { Icon } from './icon.ts';
import { onKitFontChange } from './kit-font.ts';
import { Label } from './label.ts';
import { createMeter, type GuideProgressStyle, type Meter } from './guide-progress.ts';
import { GestureHand, gestureHandModel, type GestureName } from './gesture-hand.ts';
import { GESTURE_ICONS } from './gesture-icons.ts';
import { VisualResources } from './resources.ts';
import { play } from './sound.ts';
import { COLORS, approach, material, roundedBox } from './theme.ts';
import { defaultTheme, setVisualComposition, styleMesh, type ThemeOptions, type UiKitThemeSelection } from './visual-theme.ts';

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
  /** bar width, metres (default: fits the first content, at least 0.24, six times its height); longer later text is scaled to fit */
  width?: number;
  /** how far in front of its own position the bar floats, metres (default 0.02) */
  lift?: number;
  /** show the round Next button at the right (emits 'next') */
  next?: boolean;
  /** 0..1 fills the progress channel from the left; null or omitted: no progress */
  progress?: number | null;
  /** start shown (default false: call show()) */
  shown?: boolean;
  /** the glass's frost in glass themes (frost.ts); default the kit's */
  frost?: Frost;
  /** how progress shows: 'edge' (default) a capsule along the lower inside, 'ring' around the icon, 'wash' a fill behind the text */
  progressStyle?: GuideProgressStyle;
  /** the GestureHand model for `gesture` (default the kit's, setGestureHandModel) */
  handModel?: string | null;
  /**
   * The glass's tone in glass themes: 'light' (default) a light frosted tint with dark ink, like a welcome card or modal,
   * whatever is behind the bar; 'dark' the clear glass that takes the background's colour, with light ink.
   */
  tone?: GuideBarTone;
  /** play the kit's 'on' sound when progress reaches 100% (default false: the app's own sound marks the moment) */
  completeSound?: boolean;
}
export type GuideBarTone = 'light' | 'dark';
/** The light tone: a pale frosted tint, less transmission so it reads light over dark scenes, and dark ink on it. */
export const GUIDE_LIGHT_TONE = Object.freeze({ tint: '#f1f4f8', transmission: 0.5, ink: '#18212d', muted: '#4e5868', eyebrowMix: 0.12 });

/** Bar height: a slim pill, a sixth of its default width; the ends are fully round. */
export const GUIDE_BAR_HEIGHT = 0.04;
/** Type: a small, spaced, uppercase eyebrow in the accent over a clearly larger semibold line in the theme's ink. */
export const GUIDE_TYPE = Object.freeze({ label: 0.0054, labelTracking: 0.16, labelWeight: 700, text: 0.0088, textWeight: 600 });

const H = GUIDE_BAR_HEIGHT, R = H / 2, MIN_W = 0.24, MAX_W = 0.6;
/** The glass slab's depth (the Board's 6 mm) and where text and the progress channel sit on its face. */
const DEPTH = 0.006, FACE = DEPTH + 0.0015;
/** Next: the kit's round Button at 56% (28 mm), concentric with the bar's right end; the chevron at 44% (22 mm). */
const NEXT_SCALE = 0.56, CHEVRON_SCALE = 0.44, ROUND = 0.05, ICON = 0.017, GAP = 0.006;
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
/** Tints a glass slab to the light tone (glass themes only: their panels transmit, so a pale tint needs less of it). */
function toneGlass(mesh: THREE.Mesh, light: boolean): void {
  const m = mesh.material as THREE.MeshPhysicalMaterial;
  if (!light || !m?.isMeshPhysicalMaterial || m.transmission <= 0) return;
  m.color.set(GUIDE_LIGHT_TONE.tint);
  m.transmission = Math.min(m.transmission, GUIDE_LIGHT_TONE.transmission);
}

export class GuideBar extends Control {
  readonly width: number;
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
  private readonly textRight: number;
  /** the check that replaces the gesture icon once progress reaches 100% */
  private readonly check: Icon;
  private completed = false;
  /** the animated hand for content with a `gesture`, made on first use */
  private hand: GestureHand | null = null;
  private readonly handModel?: string | null;
  readonly tone: GuideBarTone;
  /** whether reaching 100% plays the kit's 'on' sound (option `completeSound`, default false) */
  readonly completeSound: boolean;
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
    const controls = (this.hasNext ? ROUND * NEXT_SCALE + GAP : 0) + (options.detail ? ROUND * CHEVRON_SCALE + GAP : 0);
    const w = this.width = options.width ?? THREE.MathUtils.clamp(textLeftInset(this.content) + textNeed(this.content) + controls + R * 0.9, MIN_W, MAX_W);
    this.pane = glassSlab(w, H, R, this.frost);
    // Left: the gesture icon, centred in the bar's round end.
    this.icon = new Icon(this.content.icon ?? [], { size: ICON, stroke: 1.75 });
    this.icon.position.set(-w / 2 + R * 1.05, 0, FACE);
    this.verb = new Label(this.content.label ?? '', { size: GUIDE_TYPE.label, weight: GUIDE_TYPE.labelWeight, tracking: GUIDE_TYPE.labelTracking, uppercase: true, align: 'left', color: eyebrowInk(COLORS.accent) });
    this.sentence = new Label(this.content.text, { size: GUIDE_TYPE.text, weight: GUIDE_TYPE.textWeight, align: 'left' });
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
    // The text runs up to the controls (or the bar's right end); the check takes the icon's place at 100%.
    this.textRight = this.hasNext || options.detail ? this.chevronButton.position.x - ROUND * CHEVRON_SCALE / 2 - GAP : w / 2 - R;
    this.check = new Icon(Check, { size: ICON, stroke: 2.25 });
    this.check.position.copy(this.icon.position);
    this.check.visible = false;
    this.sheet.add(this.pane, this.icon, this.check, this.textGroup, this.chevronButton, this.nextButton, this.detailSheet);
    this.sheet.position.z = this.lift;
    this.add(this.sheet);
    // The bar's glass takes fingers and the mouse, so nothing behind it reacts through it; a press opens the detail.
    this.blocker = this.target(new PokeTarget(this.sheet, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < H / 2, top: DEPTH, travel: 0.004 }));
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
    this.meter = createMeter(this.progressStyle, { width: w, height: H, textLeft: -w / 2 + textLeftInset(this.content), controlsLeft: this.textRight, iconX: this.icon.position.x });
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
    super.setTheme(selection);
    this.detail?.visuals.setTheme(selection);
  }

  /** Slides the bar up into place. */
  show(): void { if (this.isShown) return; this.isShown = true; this.visible = true; this.syncTargets(); this.emit('open', {}); }
  /** Slides it out; it stops taking input at once. */
  hide(): void { if (!this.isShown) return; this.isShown = false; this.expanded = false; this.syncTargets(); this.emit('close', {}); }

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
    // Enter and exit: a short rise and fade (about 250 ms); no scaling.
    this.shown = approach(this.shown, this.isShown ? 1 : 0, dt, 14);
    if (!this.isShown && this.shown < 0.02) this.visible = false;
    const s = this.shown, dim = this.enabled ? 1 : 0.45;
    this.sheet.position.set(0, -(1 - s) * 0.012, this.lift);
    setVisualComposition(this.pane, { opacity: s, transparent: s < 0.999 });
    // Text change: out (fade and a few millimetres up), swap, in (from a few millimetres below).
    if (this.pending) {
      this.textShown = approach(this.textShown, 0, dt, 20);
      if (this.textShown < 0.03) { this.content = this.pending; this.pending = null; this.layout(); this.textShown = 0; }
    } else this.textShown = approach(this.textShown, 1, dt, 16);
    const t = this.textShown;
    this.textGroup.position.y = (this.pending ? 1 - t : t - 1) * 0.003;
    for (const label of [this.verb, this.sentence]) label.opacity = t * s * dim;
    for (const button of [this.nextButton, this.chevronButton]) { if (s < 0.999) setVisualComposition(button, { opacity: s, transparent: true }); button.update(dt); }
    // Progress, eased toward its value; the meter shows only while there is one. At 100% the fill flashes, the check
    // takes the gesture icon's place and 'complete' is emitted once (again after the value drops and returns).
    const known = this.progress !== null;
    this.meter.root.visible = known && s > 0.02;
    let checkShown = 0;
    if (known) {
      const before = this.shownProgress;
      this.shownProgress = approach(this.shownProgress, this.progress!, dt, 9);
      const complete = this.progress === 1 && this.shownProgress > 0.995;
      if (complete && !this.completed) { this.completed = true; this.pulse = 1; if (this.completeSound) play('on'); this.emit('complete', {}); }
      if (!complete) this.completed = false;
      this.pulse = Math.max(0, this.pulse - dt * 2.2);
      this.done = approach(this.done, complete ? 1 : 0, dt, 10);
      const moving = Math.min(1, Math.abs(this.shownProgress - before) / Math.max(dt, 1e-3) * 2.5);
      this.meter.update({ value: this.shownProgress, moving, pulse: this.pulse, done: this.done, opacity: s * dim });
      checkShown = this.icon.visible || this.hand?.visible ? this.done : 0;
    } else { this.done = 0; this.pulse = 0; this.completed = false; }
    // The hand replaces the line icon once its model has loaded; it animates only while the bar shows.
    const handShown = !!this.hand?.visible && this.hand.ready;
    if (this.hand) { this.hand.opacity = handShown ? t * s * dim * (1 - checkShown) : 0; if (handShown && s > 0.02) this.hand.update(dt); }
    setIconOpacity(this.icon, t * s * dim * (1 - checkShown) * (handShown ? 0 : 1));
    this.check.visible = checkShown > 0.02;
    setIconOpacity(this.check, s * dim * checkShown);
    // Detail: rises out of the bar.
    this.open = approach(this.open, this.expanded && this.isShown ? 1 : 0, dt, 14);
    this.detailSheet.visible = this.open > 0.02;
    this.detailSheet.position.y = -(1 - this.open) * 0.006;
    if (this.detail) { setVisualComposition(this.detail.pane, { opacity: this.open * s, transparent: this.open * s < 0.999 }); this.detail.body.opacity = this.open * s; }
    this.chevronButton.rotation.z = Math.PI * this.open;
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
    this.verb.set(this.verb.value, light ? eyebrowInkLight(accent) : eyebrowInk(accent));
    this.sentence.set(this.sentence.value, ink);
    this.icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) m.color.set(ink); });
    this.check.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m?.color) m.color.set(accent); });
    this.meter.setColors(accent, light ? GUIDE_LIGHT_TONE.muted : this.theme.colors.muted);
    this.hand?.setColor(accent);
    this.hand?.setLightSurface(light);
    if (this.detail) this.detail.body.set(this.detail.body.value, ink);
    this.fade(0);
  }

  /** Places the text, icon, chevron and detail for the current content. */
  private layout(): void {
    const c = this.content, w = this.width;
    const icon = c.icon?.length ? c.icon : c.gesture ? GESTURE_ICONS[c.gesture] : null, hasIcon = !!icon;
    this.icon.visible = hasIcon;
    if (icon) this.icon.set(icon);
    // A gesture: the animated hand in the icon slot (the line icon shows until its model has loaded, or without one).
    const model = this.handModel === undefined ? gestureHandModel() : this.handModel;
    if (c.gesture && model && !this.hand) {
      this.hand = new GestureHand({ gesture: c.gesture, model: this.handModel, size: H - 0.008, color: kitAccent(this.theme.colors.accent) });
      this.hand.position.copy(this.icon.position);
      this.hand.setLightSurface(this.lightTone());
      this.sheet.add(this.hand);
    }
    if (this.hand) { this.hand.visible = !!c.gesture; if (c.gesture) this.hand.setGesture(c.gesture); }
    const left = -w / 2 + textLeftInset(c);
    this.verb.visible = !!c.label;
    this.verb.set(c.label ?? '');
    this.sentence.set(c.text);
    // Text longer than the room the bar has is scaled to fit, never clipped or run under the buttons.
    const room = this.textRight - left, need = textNeed(c);
    this.textGroup.scale.setScalar(need > room ? room / need : 1);
    this.textGroup.position.x = left;
    // Two levels optically centred on the bar; one line sits on the axis. With progress the block rises a little to
    // leave the channel room below.
    const up = this.progress !== null && this.progressStyle === 'edge' ? 0.0026 : 0;
    this.verb.position.set(0, 0.0058 + up, 0);
    this.sentence.position.set(0, (c.label ? -0.0028 : 0.0004) + up, 0);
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
    this.detail = { text: c.detail, pane, body, visuals };
  }

  private disposeDetail(): void {
    if (!this.detail) return;
    this.detail.visuals.dispose(); this.detail.body.dispose();
    this.detailSheet.clear();
    this.detail = null;
  }

  private syncTargets(): void {
    const live = this.enabled && this.isShown;
    this.blocker.enabled = live;
    this.nextButton.visible = this.hasNext;
    this.nextButton.setEnabled(live && this.hasNext);
    this.chevronButton.setEnabled(live && !!this.current.detail);
  }
}

/** The text block's left edge from the bar's left end: after the icon, or the round end alone. */
const textLeftInset = (c: GuideContent) => (c.icon?.length || c.gesture ? H : R);
/** The room the content's text needs, metres. */
function textNeed(c: GuideContent): number {
  const family = defaultTheme.typography.family;
  return Math.max(textWidth(c.text, GUIDE_TYPE.text, GUIDE_TYPE.textWeight, family),
    c.label ? textWidth(c.label.toUpperCase(), GUIDE_TYPE.label, GUIDE_TYPE.labelWeight, family, GUIDE_TYPE.labelTracking) : 0);
}

function setIconOpacity(icon: Icon, opacity: number): void {
  icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) { m.transparent = true; m.opacity = opacity; } });
}
