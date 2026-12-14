// GuideBar: the instruction bar docked at the bottom centre of an app's stage. A slim, bright frosted pill (cool white
// glass with a crisp edge highlight and a soft shadow) holding a gesture icon, a small spaced uppercase eyebrow in the
// accent colour over the instruction line ("CLEAR" / "Wipe the molecules away"), an optional progress channel in the
// accent colour, an optional chevron that opens a short detail sheet above it and an optional round Next button. Hands
// press its buttons and the bar itself (which also opens the detail); the mouse clicks them. Every part is a flat
// three.js plane, so both eyes of a 3D display draw it, and it looks the same whatever renders behind it.
import * as THREE from 'three';
import { ChevronRight, ChevronUp, type IconNode } from 'lucide';
import { PokeTarget, type Interactor } from '../index.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { Icon } from './icon.ts';
import { Label } from './label.ts';
import { onKitFontChange } from './kit-font.ts';
import { play } from './sound.ts';
import { COLORS, approach } from './theme.ts';
import { resolveUiKitTheme, type ThemeOptions, type UiKitThemeSelection } from './visual-theme.ts';

export interface GuideContent {
  /** the eyebrow: a short verb or label above the line ('Clear'), drawn small, spaced and uppercase; omit for the line alone */
  label?: string;
  /** the instruction line ('Wipe the molecules away') */
  text: string;
  /** a line icon for the gesture (GESTURE_ICONS, or any Lucide icon); null or omitted: no icon */
  icon?: IconNode | null;
  /** a short text the chevron opens above the bar ('\n' starts a new line; long lines wrap); omit for no chevron */
  detail?: string;
}

export interface GuideBarOptions extends GuideContent, ThemeOptions {
  /** bar width, metres (default 0.24: six times its height) */
  width?: number;
  /** how far in front of its own position the bar floats, metres (default 0.02) */
  lift?: number;
  /** show the round Next button at the right (emits 'next') */
  next?: boolean;
  /** 0..1 fills the progress channel from the left; null or omitted: no progress */
  progress?: number | null;
  /** start shown (default false: call show()) */
  shown?: boolean;
}

/** Bar height: a slim pill, a sixth of its default width; the ends are fully round. */
export const GUIDE_BAR_HEIGHT = 0.04;
/**
 * Type: a small, spaced, uppercase eyebrow in a darkened accent over a clearly larger, semibold line in near-black ink;
 * one family (the kit's), hierarchy by size and weight.
 */
export const GUIDE_TYPE = Object.freeze({ label: 0.0058, labelTracking: 0.16, labelWeight: 700, text: 0.0095, textWeight: 600 });
/** The bar's colours: cool white frosted glass, dark ink (the bar is bright in every theme, like the reference). */
export const GUIDE_COLORS = Object.freeze({ glassTop: '#ffffff', glassMid: '#e2ecfb', glassEnd: '#c4d7f3', ink: '#141a26', muted: '#4a5568' });

const H = GUIDE_BAR_HEIGHT, R = H / 2;
/** The Next button: a flat accent disc in the bar's right end, concentric with it. */
const NEXT_R = 0.0145, CHEVRON_HIT = 0.014, ICON = 0.017, GAP = 0.009;
/** The progress channel: 3 mm tall, along the lower inside of the bar, under the text; its track clearly visible. */
const FILL_H = 0.003, FILL_BOTTOM = 0.0046, TRACK_OPACITY = 0.24;
const DETAIL_SIZE = 0.0082, DETAIL_GAP = 0.006, DETAIL_PAD = 0.014, DETAIL_RADIUS = 0.014;
/** Canvas pixels per metre for the glass textures; the shadow's margin around the pane. */
const PX_PER_M = 4800, SHADOW_M = 0.012;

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

/**
 * A frosted pane: a cool white-to-blue glass fill with a bright inner highlight along the top and a crisp 0.4 mm edge,
 * as a plane mesh `w` x `h` metres centred on the pane, with its soft drop shadow as a child plane behind it. The glass
 * writes depth (its transparent corners are discarded), so text and controls behind the bar never show through it.
 */
function frostedPane(w: number, h: number, radius: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const fullW = w + 2 * SHADOW_M, fullH = h + 2 * SHADOW_M;
  const canvas = (cw: number, ch: number) => { const c = document.createElement('canvas'); c.width = Math.ceil(cw * PX_PER_M); c.height = Math.ceil(ch * PX_PER_M); return c; };
  const texture = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
  // The glass, drawn to the pane's own size.
  const glassCanvas = canvas(w, h), x = glassCanvas.getContext('2d')!, k = glassCanvas.width / w;
  const pw = glassCanvas.width, ph = glassCanvas.height, pr = Math.min(radius * k, ph / 2);
  const path = (inset = 0) => { x.beginPath(); x.roundRect(inset, inset, pw - 2 * inset, ph - 2 * inset, Math.max(0, pr - inset)); };
  const g = x.createLinearGradient(0, 0, pw, ph);
  g.addColorStop(0, GUIDE_COLORS.glassTop); g.addColorStop(0.55, GUIDE_COLORS.glassMid); g.addColorStop(1, GUIDE_COLORS.glassEnd);
  path(); x.fillStyle = g; x.fill();
  x.save(); path(); x.clip();
  const hl = x.createLinearGradient(0, 0, 0, ph * 0.5); hl.addColorStop(0, 'rgba(255,255,255,0.55)'); hl.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = hl; x.fillRect(0, 0, pw, ph * 0.5); x.restore();
  const edge = x.createLinearGradient(0, 0, 0, ph); edge.addColorStop(0, 'rgba(255,255,255,0.95)'); edge.addColorStop(1, 'rgba(120,145,190,0.35)');
  x.lineWidth = 0.0004 * k; path(x.lineWidth / 2); x.strokeStyle = edge; x.stroke();
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture(glassCanvas), transparent: true, alphaTest: 0.05, depthWrite: true }));
  // The shadow: soft, offset downward (light from above), only outside the pane.
  const shadowCanvas = canvas(fullW, fullH), sx = shadowCanvas.getContext('2d')!, sk = shadowCanvas.width / fullW, m = SHADOW_M * sk;
  const shadowPath = () => { sx.beginPath(); sx.roundRect(m, m, w * sk, h * sk, Math.min(radius * sk, (h * sk) / 2)); };
  sx.save(); sx.shadowColor = 'rgba(6,10,26,0.28)'; sx.shadowBlur = 0.008 * sk; sx.shadowOffsetY = 0.002 * sk; shadowPath(); sx.fillStyle = '#000'; sx.fill(); sx.restore();
  sx.save(); sx.globalCompositeOperation = 'destination-out'; shadowPath(); sx.fill(); sx.restore();
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(fullW, fullH), new THREE.MeshBasicMaterial({ map: texture(shadowCanvas), transparent: true, depthWrite: false }));
  shadow.position.z = -0.0003;
  pane.add(shadow);
  pane.userData.keepLook = shadow.userData.keepLook = true;
  return pane;
}

/** Releases a frosted pane and its shadow. */
function disposePane(pane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>): void {
  for (const mesh of [pane, pane.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>]) { mesh.geometry.dispose(); mesh.material.map?.dispose(); mesh.material.dispose(); }
}

/** A round flat disc (the Next button's face) as a texture, accent with a lighter top, `r` metres. */
function accentDisc(r: number, accent: string): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 256;
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * r * 1.3, 2 * r * 1.3), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
  mesh.userData.keepLook = true;
  paintDisc(mesh, accent, 0);
  return mesh;
}
function paintDisc(mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>, accent: string, pressed: number): void {
  const texture = mesh.material.map as THREE.CanvasTexture, canvas = texture.image as HTMLCanvasElement, x = canvas.getContext('2d')!;
  const c = 128, r = 128 / 1.3;
  x.clearRect(0, 0, 256, 256);
  x.save(); x.shadowColor = 'rgba(10,30,80,0.3)'; x.shadowBlur = 8; x.shadowOffsetY = 3;
  // A saturated accent face, slightly lighter at the top (as the reference's Next disc), darker while pressed.
  const top = mixSrgb(accent, '#ffffff', 0.08 * (1 - pressed)), base = mixSrgb(accent, '#0b1a3a', 0.22 + 0.2 * pressed);
  const g = x.createLinearGradient(0, c - r, 0, c + r); g.addColorStop(0, top); g.addColorStop(1, base);
  x.beginPath(); x.arc(c, c, r, 0, Math.PI * 2); x.fillStyle = g; x.fill(); x.restore();
  x.beginPath(); x.arc(c, c, r - 1.5, 0, Math.PI * 2); x.strokeStyle = 'rgba(255,255,255,0.28)'; x.lineWidth = 1.5; x.stroke();
  texture.needsUpdate = true;
}

/** Mixes two colours in sRGB (as a designer mixes them), not in linear light, which washes a mix out. */
function mixSrgb(a: string, b: string, t: number): string {
  const ca = new THREE.Color(a).convertLinearToSRGB(), cb = new THREE.Color(b).convertLinearToSRGB();
  return `#${ca.lerp(cb, t).convertSRGBToLinear().getHexString()}`;
}

/** The accent as ink on the bright glass: darkened until small text keeps contrast. */
const accentInk = (accent: string) => mixSrgb(accent, '#10204a', 0.3);
const kitAccent = (accent: string) => (accent.toLowerCase() === '#ffffff' ? COLORS.accent : accent);

export class GuideBar extends Control {
  readonly width: number;
  readonly lift: number;
  /** the round Next button (its centre is the button's centre); emits the bar's 'next' */
  readonly nextButton = new THREE.Group();
  /** the chevron that opens the detail */
  readonly chevronButton = new THREE.Group();
  isShown = false;
  expanded = false;
  private content: GuideContent;
  private pending: GuideContent | null = null;
  private readonly sheet = new THREE.Group();
  private readonly pane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly disc: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly arrow: Icon;
  private readonly chevron: Icon;
  private readonly icon: Icon;
  private readonly verb: Label;
  private readonly sentence: Label;
  private readonly textGroup = new THREE.Group();
  private released = false;
  private readonly offFont: () => void;
  private readonly fill: { root: THREE.Group; track: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; bar: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; width: number };
  private readonly detailSheet = new THREE.Group();
  /** the detail's pane and text, rebuilt when the detail text changes */
  private detail: { text: string; pane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; body: Label } | null = null;
  private readonly blocker: PokeTarget;
  private readonly nextTarget: PokeTarget;
  private readonly chevronTarget: PokeTarget;
  private readonly hasNext: boolean;
  private progress: number | null;
  private shownProgress = 0;
  private shown = 0;
  private textShown = 1;
  private open = 0;
  private pressed = 0;
  private accent: string = COLORS.accent;

  constructor(options: GuideBarOptions) {
    super(options.label ?? options.text, 0);
    this.title.visible = this.status.visible = false;  // the bar shows its own text
    this.width = options.width ?? 0.24;
    this.lift = options.lift ?? 0.02;
    this.hasNext = !!options.next;
    this.progress = options.progress === undefined || options.progress === null ? null : THREE.MathUtils.clamp(options.progress, 0, 1);
    this.shownProgress = this.progress ?? 0;
    this.content = { label: options.label, text: options.text, icon: options.icon ?? null, detail: options.detail };
    const w = this.width;
    this.pane = frostedPane(w, H, R);
    const face = 0.0004;
    // Left: the gesture icon, centred in the bar's round end.
    this.icon = new Icon(this.content.icon ?? [], { size: ICON, color: GUIDE_COLORS.ink, stroke: 1.75 });
    this.icon.position.set(-w / 2 + R * 1.05, 0, face);
    this.verb = new Label(this.content.label ?? '', { size: GUIDE_TYPE.label, weight: GUIDE_TYPE.labelWeight, tracking: GUIDE_TYPE.labelTracking, uppercase: true, align: 'left', color: accentInk(this.accent) });
    this.sentence = new Label(this.content.text, { size: GUIDE_TYPE.text, weight: GUIDE_TYPE.textWeight, align: 'left', color: GUIDE_COLORS.ink });
    this.textGroup.add(this.verb, this.sentence);
    this.textGroup.position.z = face;
    // Right: the Next disc concentric with the bar's right end; the chevron before it.
    const nextX = w / 2 - R;
    this.disc = accentDisc(NEXT_R, this.accent);
    this.arrow = new Icon(ChevronRight, { size: 0.0135, color: '#ffffff', stroke: 2.5 });
    this.arrow.position.z = 0.0002;
    this.nextButton.add(this.disc, this.arrow);
    this.nextButton.position.set(nextX, 0, face);
    this.chevron = new Icon(ChevronUp, { size: 0.013, color: GUIDE_COLORS.muted, stroke: 2.25 });
    this.chevronButton.add(this.chevron);
    this.chevronButton.position.set(this.hasNext ? nextX - NEXT_R - GAP - 0.0065 : nextX, 0, face);
    // Progress: a rounded channel along the lower inside, from the text's left edge to the right controls.
    const fillLeft = -w / 2 + (this.content.icon?.length ? H : R), fillRight = this.chevronButton.position.x - 0.012;
    const fillW = Math.max(0.02, fillRight - fillLeft), flat = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const track = new THREE.Mesh(roundedRect(fillW, FILL_H), flat('#2a3a5c', TRACK_OPACITY));
    const bar = new THREE.Mesh(roundedRect(FILL_H, FILL_H), flat(this.accent, 1));
    bar.position.z = 0.0001;
    track.userData.keepLook = bar.userData.keepLook = true;
    const fillRoot = new THREE.Group(); fillRoot.add(track, bar);
    fillRoot.position.set(fillLeft + fillW / 2, -H / 2 + FILL_BOTTOM + FILL_H / 2, face);
    this.fill = { root: fillRoot, track, bar, width: fillW };
    this.sheet.add(this.pane, this.icon, this.textGroup, this.chevronButton, this.nextButton, fillRoot, this.detailSheet);
    this.sheet.position.z = this.lift;
    this.add(this.sheet);
    // The bar's glass takes fingers and the mouse, so nothing behind it reacts through it; a press opens the detail.
    this.blocker = this.target(new PokeTarget(this.sheet, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < H / 2, top: 0.001, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.listen(this.blocker, (e) => { if (e.type === 'start' && this.content.detail) this.toggle(sourceOf(e.source)); });
    // The round targets stand a little in front of the glass so they win over it; the core adds its poke margin.
    this.nextTarget = this.target(new PokeTarget(this.nextButton, { inside: (x, y) => Math.hypot(x, y) < NEXT_R, top: 0.003, travel: 0.003 }));
    this.listen(this.nextTarget, (e) => { if (e.type === 'start') { play('press'); this.emit('next', { source: sourceOf(e.source) }); } });
    this.chevronTarget = this.target(new PokeTarget(this.chevronButton, { inside: (x, y) => Math.hypot(x, y) < CHEVRON_HIT, top: 0.003, travel: 0.003 }));
    this.listen(this.chevronTarget, (e) => { if (e.type === 'start') this.toggle(sourceOf(e.source)); });
    this.layout();
    // The detail's lines were measured with the face the page had then; wrap them again once the real face arrives.
    this.offFont = onKitFontChange(() => { if (this.detail) { this.disposeDetail(); this.layout(); } });
    this.isShown = !!options.shown;
    this.shown = this.isShown ? 1 : 0;
    this.visible = this.isShown;
    this.syncTargets();
    if (options.theme) this.setTheme(options.theme);
  }

  /** The content on show (or about to show, while the bar is changing text). */
  get current(): GuideContent { return this.pending ?? this.content; }

  /** Releases everything once; a second call does nothing. */
  override dispose(): void {
    if (this.released) return;
    this.released = true;
    this.offFont();
    this.disposeDetail();
    disposePane(this.pane);
    for (const mesh of [this.disc, this.fill.track, this.fill.bar] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[]) {
      mesh.geometry.dispose(); mesh.material.map?.dispose(); mesh.material.dispose();
    }
    for (const icon of [this.icon, this.arrow, this.chevron]) icon.dispose();
    this.verb.dispose(); this.sentence.dispose();
    super.dispose();
  }

  attach(object: THREE.Object3D): this;
  attach(interactor: Interactor): this;
  override attach(target: THREE.Object3D | Interactor): this { return super.attach(target as never); }

  setEnabled(v: boolean): void { super.setEnabled(v); this.syncTargets(); }

  // The bar paints its own textures (no themed kit meshes to restyle): it takes the theme's colours and type directly.
  override setTheme(selection: UiKitThemeSelection): void {
    const theme = resolveUiKitTheme(selection);
    if (theme === this.theme) return;
    this.theme = theme;
    this.refreshTheme();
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
    const next = { label: content.label, text: content.text, icon: content.icon ?? null, detail: content.detail };
    const same = (a: GuideContent) => a.label === next.label && a.text === next.text && a.icon === next.icon && a.detail === next.detail;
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
    // Text change: out (fade and a few millimetres up), swap, in (from a few millimetres below).
    if (this.pending) {
      this.textShown = approach(this.textShown, 0, dt, 20);
      if (this.textShown < 0.03) { this.content = this.pending; this.pending = null; this.layout(); this.textShown = 0; }
    } else this.textShown = approach(this.textShown, 1, dt, 16);
    const t = this.textShown;
    this.textGroup.position.y = (this.pending ? 1 - t : t - 1) * 0.003;
    this.pane.material.opacity = s; (this.pane.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = s;
    for (const label of [this.verb, this.sentence]) label.opacity = t * s * dim;
    setIconOpacity(this.icon, t * s * dim); setIconOpacity(this.chevron, s * dim); setIconOpacity(this.arrow, s * dim);
    // Next: darkens while pressed.
    const pressed = approach(this.pressed, this.nextTarget.state.held ? 1 : 0, dt, 24);
    if (Math.abs(pressed - this.pressed) > 0.01) { this.pressed = pressed; paintDisc(this.disc, this.accent, pressed); }
    this.disc.material.opacity = s * dim;
    // Progress, eased toward its value; the channel shows only while there is one.
    const known = this.progress !== null;
    this.fill.root.visible = known && s > 0.02;
    if (known) {
      this.shownProgress = approach(this.shownProgress, this.progress!, dt, 10);
      const fillW = this.shownProgress * this.fill.width;
      this.fill.bar.visible = fillW > 0.0005;
      const target = Math.max(FILL_H, fillW);
      if (Math.abs(target - (this.fill.bar.geometry.userData.width as number)) > 0.0003) {
        this.fill.bar.geometry.dispose();
        this.fill.bar.geometry = roundedRect(target, FILL_H);
      }
      this.fill.bar.position.x = -this.fill.width / 2 + (this.fill.bar.geometry.userData.width as number) / 2;
      this.fill.track.material.opacity = TRACK_OPACITY * s; this.fill.bar.material.opacity = s * dim;
    }
    // Detail: rises out of the bar.
    this.open = approach(this.open, this.expanded && this.isShown ? 1 : 0, dt, 14);
    this.detailSheet.visible = this.open > 0.02;
    this.detailSheet.position.y = -(1 - this.open) * 0.006;
    if (this.detail) {
      this.detail.pane.material.opacity = this.open * s; (this.detail.pane.children[0] as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>).material.opacity = this.open * s;
      this.detail.body.opacity = this.open * s;
    }
    this.chevronButton.rotation.z = Math.PI * this.open;
  }

  protected refreshTheme(): void {
    // The bar keeps its bright glass and dark ink in every theme; the accent (eyebrow, Next, progress) is the theme's.
    const accent = kitAccent(this.theme.colors.accent);
    if (accent === this.accent) return;
    this.accent = accent;
    this.verb.set(this.verb.value, accentInk(accent));
    this.fill.bar.material.color.set(accent);
    paintDisc(this.disc, accent, this.pressed);
  }

  /** Places the text, icon, chevron and detail for the current content. */
  private layout(): void {
    const c = this.content, w = this.width, hasIcon = !!c.icon?.length;
    this.icon.visible = hasIcon;
    if (hasIcon) this.icon.set(c.icon!);
    const left = -w / 2 + (hasIcon ? H : R);
    this.verb.visible = !!c.label;
    this.verb.set(c.label ?? '');
    this.sentence.set(c.text);
    // Two levels optically centred on the bar; one line sits on the axis. With progress the block rises a little to
    // leave the channel room below.
    const up = this.progress !== null ? 0.0016 : 0;
    this.verb.position.set(left, 0.0058 + up, 0);
    this.sentence.position.set(left, (c.label ? -0.0028 : 0.0004) + up, 0);
    this.chevronButton.visible = !!c.detail;
    this.syncTargets();
    // The detail sheet: wrapped to the bar's width, its height from its lines; rebuilt only when its text changes.
    if (this.detail?.text === c.detail) return;
    this.disposeDetail();
    if (!c.detail) return;
    const lines = wrapText(c.detail, w - 2 * DETAIL_PAD, DETAIL_SIZE, this.theme.typography.family);
    const h = Math.max(0.032, lines.length * DETAIL_SIZE * 1.4 + 2 * DETAIL_PAD);
    const pane = frostedPane(w, h, DETAIL_RADIUS);
    const body = new Label(lines.join('\n'), { size: DETAIL_SIZE, weight: 400, align: 'left', color: GUIDE_COLORS.ink });
    body.position.set(-w / 2 + DETAIL_PAD, 0, 0.0004);
    const group = new THREE.Group(); group.position.y = H / 2 + DETAIL_GAP + h / 2;
    group.add(pane, body);
    this.detailSheet.add(group);
    this.detail = { text: c.detail, pane, body };
  }

  private disposeDetail(): void {
    if (!this.detail) return;
    const { pane, body } = this.detail;
    disposePane(pane); body.dispose();
    this.detailSheet.clear();
    this.detail = null;
  }

  private syncTargets(): void {
    const live = this.enabled && this.isShown;
    this.blocker.enabled = live;
    this.nextButton.visible = this.hasNext;
    this.nextTarget.enabled = live && this.hasNext;
    this.chevronTarget.enabled = live && !!this.current.detail;
  }
}

/** A flat rounded rectangle (fully round ends) `w` x `h` metres, centred; its width is kept in userData. */
function roundedRect(w: number, h: number): THREE.BufferGeometry {
  const r = Math.min(h / 2, w / 2), shape = new THREE.Shape(), x = -w / 2, y = -h / 2;
  shape.moveTo(x + r, y); shape.lineTo(x + w - r, y); shape.absarc(x + w - r, 0, r, -Math.PI / 2, Math.PI / 2, false);
  shape.lineTo(x + r, y + h); shape.absarc(x + r, 0, r, Math.PI / 2, Math.PI * 1.5, false);
  const geometry = new THREE.ShapeGeometry(shape, 12);
  geometry.userData.width = w;
  return geometry;
}

function setIconOpacity(icon: Icon, opacity: number): void {
  icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) { m.transparent = true; m.opacity = opacity; } });
}
