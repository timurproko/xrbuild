// GuideBar: the instruction bar docked at the bottom centre of an app's stage. A frosted glass pill (the background
// shows through blurred, in its own colours) lifted toward the viewer, holding a gesture icon, a small uppercase verb
// over a sentence ("CLEAR" / "Wipe the molecules away"), an optional progress fill along its lower edge, an optional
// chevron that opens a short detail sheet above it and an optional round Next button. Hands press its buttons and the
// bar itself (which also opens the detail); the mouse clicks them. Three.js objects: drawn in both eyes of a 3D display.
import * as THREE from 'three';
import { ArrowRight, ChevronUp, type IconNode } from 'lucide';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { GlassEdge } from './glass-edge.ts';
import { Icon } from './icon.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { approach, glass, roundedBox } from './theme.ts';
import { VisualResources } from './resources.ts';
import { setVisualComposition, styleMesh, type ThemeOptions, type UiKitThemeSelection } from './visual-theme.ts';

export interface GuideContent {
  /** the small uppercase verb or label above the sentence ('Clear'); omit for the sentence alone */
  label?: string;
  /** the instruction sentence ('Wipe the molecules away') */
  text: string;
  /** a line icon for the gesture (GESTURE_ICONS, or any Lucide icon); null or omitted: no icon */
  icon?: IconNode | null;
  /** a short text the chevron opens above the bar ('\n' starts a new line; long lines wrap); omit for no chevron */
  detail?: string;
}

export interface GuideBarOptions extends GuideContent, ThemeOptions {
  /** bar width, metres (default 0.44) */
  width?: number;
  /** how far in front of its own position the bar floats, metres (default 0.03) */
  lift?: number;
  /** show the round Next button at the right (emits 'next') */
  next?: boolean;
  /** 0..1 fills the bar's lower edge from the left; null or omitted: no progress */
  progress?: number | null;
  /** start shown (default false: call show()) */
  shown?: boolean;
}

/** Bar height: a 50 mm round button with 11 mm of glass around it; the ends are fully round. */
export const GUIDE_BAR_HEIGHT = 0.072;
/** Type scale: the verb is small tracked capitals, the sentence about 1.7x its size in a regular weight. */
export const GUIDE_TYPE = Object.freeze({ label: 0.0066, labelTracking: 0.14, labelWeight: 700, text: 0.0112, textWeight: 400 });
const H = GUIDE_BAR_HEIGHT, R = H / 2, DEPTH = 0.006, PAD = (H - 0.05) / 2, GAP = 0.008, BUTTON = 0.05;
/** The icon box: the glyph (about 5/6 of the box) is as tall as the two text lines' cap heights together. */
const ICON = 0.0175;
/** The progress fill: a thin channel just inside the lower edge, between the ends' curves. */
const FILL_H = 0.0028, FILL_INSET = 0.0045;
const DETAIL_SIZE = 0.0085, DETAIL_GAP = 0.008, DETAIL_PAD = 0.016;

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

export class GuideBar extends Control {
  readonly width: number;
  readonly lift: number;
  readonly nextButton: Button;
  readonly chevronButton: Button;
  isShown = false;
  expanded = false;
  private content: GuideContent;
  private pending: GuideContent | null = null;
  private readonly sheet = new THREE.Group();
  private readonly edge: GlassEdge;
  private readonly icon: Icon;
  private readonly verb: Label;
  private readonly sentence: Label;
  private readonly textGroup = new THREE.Group();
  private released = false;
  private readonly fill: { root: THREE.Group; track: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; bar: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; width: number };
  private readonly detailSheet = new THREE.Group();
  /** the detail's pane, edge and text, rebuilt (with their own resources) when the detail text changes */
  private detail: { text: string; body: Label; edge: GlassEdge; resources: VisualResources } | null = null;
  private readonly blocker: PokeTarget;
  private readonly offButtons: (() => void)[];
  private readonly hasNext: boolean;
  private progress: number | null;
  private shownProgress = 0;
  private shown = 0;
  private textShown = 1;
  private open = 0;
  private fillBuiltW = 0;

  constructor(options: GuideBarOptions) {
    super(options.label ?? options.text, 0);
    this.title.visible = this.status.visible = false;  // the bar shows its own text
    this.width = options.width ?? 0.44;
    this.lift = options.lift ?? 0.03;
    this.hasNext = !!options.next;
    this.progress = options.progress === undefined || options.progress === null ? null : THREE.MathUtils.clamp(options.progress, 0, 1);
    this.shownProgress = this.progress ?? 0;
    this.content = { label: options.label, text: options.text, icon: options.icon ?? null, detail: options.detail };
    const w = this.width;
    // The glass: the Dialog's pane and film roles, so every theme draws the bar as it draws its sheets.
    const pane = styleMesh(new THREE.Mesh(roundedBox(w, H, DEPTH, R, 0.0005), glass()), 'dialogPane', { shape: 'box', args: [w, H, DEPTH, R, 0.0005] });
    const film = styleMesh(new THREE.Mesh(roundedBox(w - 0.002, H - 0.002, 0.0005, R - 0.001), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, depthWrite: false })), 'dialogFilm', { shape: 'box', args: [w - 0.002, H - 0.002, 0.0005, R - 0.001] });
    film.position.z = DEPTH + 0.0002; film.userData.keepLook = true;
    this.edge = new GlassEdge({ width: w, height: H, radius: R }); this.edge.position.z = DEPTH + 0.0005;
    const face = DEPTH + 0.0015;
    // Left: the icon, centred in the bar's round end; the text block starts a gap after it.
    this.icon = new Icon(this.content.icon ?? [], { size: ICON, color: '#ffffff' });
    this.icon.position.set(-w / 2 + R, 0, face);
    this.verb = new Label(this.content.label ?? '', { size: GUIDE_TYPE.label, weight: GUIDE_TYPE.labelWeight, tracking: GUIDE_TYPE.labelTracking, uppercase: true, align: 'left' });
    this.sentence = new Label(this.content.text, { size: GUIDE_TYPE.text, weight: GUIDE_TYPE.textWeight, align: 'left' });
    this.textGroup.add(this.verb, this.sentence);
    this.textGroup.position.z = face;
    // Right: the Next button in the right end, the chevron before it; both 50 mm round, board-legal for a fingertip.
    this.nextButton = new Button({ title: '', shape: 'round', text: '', icon: ArrowRight });
    this.chevronButton = new Button({ title: '', shape: 'round', text: '', icon: ChevronUp });
    for (const button of [this.nextButton, this.chevronButton]) { button.title.visible = button.status.visible = false; setVisualComposition(button, { transparent: true }); }
    const right = w / 2 - PAD - BUTTON / 2;
    this.nextButton.position.set(right, 0, DEPTH);
    this.chevronButton.position.set(this.hasNext ? right - BUTTON - GAP : right, 0, DEPTH);
    // Progress: a thin channel inside the lower edge, its fill growing from the left; flat, in the theme's colours.
    const fillW = w - 2 * R, flat = (opacity: number) => new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false });
    const track = new THREE.Mesh(roundedBox(fillW, FILL_H, 0.0004, FILL_H / 2, 0.0001), flat(0.35));
    const bar = new THREE.Mesh(new THREE.BufferGeometry(), flat(1));
    bar.position.z = 0.0003;
    track.userData.keepLook = bar.userData.keepLook = true;
    const fillRoot = new THREE.Group(); fillRoot.add(track, bar);
    fillRoot.position.set(0, -H / 2 + FILL_INSET + FILL_H / 2, face);
    this.fill = { root: fillRoot, track, bar, width: fillW };
    this.sheet.add(pane, film, this.edge, this.icon, this.textGroup, this.nextButton, this.chevronButton, fillRoot, this.detailSheet);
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
    this.visuals.capture(this);
    this.layout();
    this.isShown = !!options.shown;
    this.shown = this.isShown ? 1 : 0;
    this.visible = this.isShown;
    this.syncTargets();
    if (options.theme) this.setTheme(options.theme);
  }

  /** The content on show (or about to show, while the bar is changing text). */
  get current(): GuideContent { return this.pending ?? this.content; }

  /** Releases everything once; a second call does nothing. The fill's geometry and materials belong to the visuals. */
  override dispose(): void {
    if (this.released) return;
    this.released = true;
    for (const off of this.offButtons.splice(0)) off();
    this.detail?.resources.dispose(); this.detail = null;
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
    this.detail?.resources.setTheme(selection);
  }

  /** Slides the bar in from below. */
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

  /** 0..1 fills the lower edge from the left (eased); null hides the progress. */
  setProgress(value: number | null): void { this.progress = value === null ? null : THREE.MathUtils.clamp(value, 0, 1); }
  get progressValue(): number | null { return this.progress; }

  /** Opens or closes the detail sheet (when the content has a detail). */
  toggle(source: InputSource | 'code' = 'code'): void {
    if (!this.content.detail) return;
    this.expanded = !this.expanded;
    if (source !== 'code') play(this.expanded ? 'on' : 'off');
    this.emit('change', { expanded: this.expanded, source });
  }

  update(dt: number): void {
    // Enter and exit: up from 1.5 cm below and a little smaller, then forward to its lift.
    this.shown = approach(this.shown, this.isShown ? 1 : 0, dt, 12);
    if (!this.isShown && this.shown < 0.02) this.visible = false;
    const s = this.shown;
    this.sheet.position.set(0, -(1 - s) * 0.015, this.lift - (1 - s) * 0.01);
    this.sheet.scale.setScalar(0.94 + 0.06 * s);
    this.edge.opacity = s * (this.enabled ? 1 : 0.3);
    // Text change: out (fade and a few millimetres up), swap, in (from a few millimetres below).
    if (this.pending) {
      this.textShown = approach(this.textShown, 0, dt, 18);
      if (this.textShown < 0.03) { this.content = this.pending; this.pending = null; this.layout(); this.textShown = 0; }
    } else this.textShown = approach(this.textShown, 1, dt, 14);
    const t = this.textShown;
    this.textGroup.position.y = (this.pending ? 1 - t : t - 1) * 0.004;
    for (const label of [this.verb, this.sentence]) label.opacity = t * s;
    this.icon.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined; if (m) { m.transparent = true; m.opacity = t * s; } });
    // Progress, eased toward its value; the channel shows only while there is one.
    const known = this.progress !== null;
    this.fill.root.visible = known && s > 0.02;
    if (known) {
      this.shownProgress = approach(this.shownProgress, this.progress!, dt, 10);
      const fillW = this.shownProgress * this.fill.width, builtW = Math.max(FILL_H, fillW);
      this.fill.bar.visible = fillW > 0.0005;
      if (Math.abs(builtW - this.fillBuiltW) > 0.0003) {
        // The bar's visuals own the fill (captured at construction): the old geometry is handed back there.
        const next = roundedBox(builtW, FILL_H, 0.0004, FILL_H / 2, 0.0001);
        this.visuals.replace(this.fill.bar.geometry, next);
        this.fill.bar.geometry = next;
        this.fillBuiltW = builtW;
      }
      this.fill.bar.position.x = -this.fill.width / 2 + this.fillBuiltW / 2;
      this.fill.track.material.opacity = 0.35 * s; this.fill.bar.material.opacity = s;
    }
    // Detail: grows up out of the bar.
    this.open = approach(this.open, this.expanded && this.isShown ? 1 : 0, dt, 14);
    this.detailSheet.visible = this.open > 0.02;
    this.detailSheet.scale.set(1, 0.85 + 0.15 * this.open, 1);
    if (this.detail) { this.detail.body.opacity = this.open; this.detail.edge.opacity = this.open; }
    this.chevronButton.rotation.z = Math.PI * this.open;
    this.nextButton.update(dt); this.chevronButton.update(dt);
    this.refreshTheme();
  }

  protected refreshTheme(): void {
    // The verb in the theme's accent, the sentence and detail in its text colour, the icon in the text colour: flat ink.
    const colors = this.theme.colors, ink = this.theme.typography.color;
    this.verb.set(this.verb.value, colors.accent === '#ffffff' ? colors.muted : colors.accent);
    this.sentence.set(this.sentence.value, ink);
    this.detail?.body.set(this.detail.body.value, ink);
    this.icon.set(this.content.icon ?? [], ink);
    this.fill.track.material.color.set(colors.track); this.fill.bar.material.color.set(colors.accent === '#ffffff' ? '#ffffff' : colors.accent);
    this.fade(0);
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
    // One line: centred on the bar's axis. Two: the verb's cap height and the sentence's together, optically centred.
    this.verb.position.set(left, 0.0072, 0);
    this.sentence.position.set(left, c.label ? -0.0042 : 0.0004, 0);
    this.chevronButton.visible = !!c.detail;
    this.syncTargets();
    // The detail sheet: wrapped to the bar's width, its height from its lines; rebuilt only when its text changes.
    if (this.detail?.text === c.detail) return;
    this.detail?.resources.dispose(); this.detail = null;
    this.detailSheet.clear();
    if (!c.detail) return;
    const lines = wrapText(c.detail, w - 2 * DETAIL_PAD, DETAIL_SIZE, this.theme.typography.family);
    const h = Math.max(0.04, lines.length * DETAIL_SIZE * 1.3 + 2 * DETAIL_PAD), radius = 0.016;
    const pane = styleMesh(new THREE.Mesh(roundedBox(w, h, DEPTH, radius, 0.0005), glass()), 'dialogPane', { shape: 'box', args: [w, h, DEPTH, radius, 0.0005] });
    const edge = new GlassEdge({ width: w, height: h, radius }); edge.position.z = DEPTH + 0.0005;
    const body = new Label(lines.join('\n'), { size: DETAIL_SIZE, weight: 400, align: 'left' });
    body.position.set(-w / 2 + DETAIL_PAD, 0, DEPTH + 0.0015);
    const group = new THREE.Group(); group.position.y = H / 2 + DETAIL_GAP + h / 2;
    group.add(pane, edge, body);
    this.detailSheet.add(group);
    const resources = new VisualResources(); resources.capture(group);
    resources.setTheme(this.theme);
    this.detail = { text: c.detail, body, edge, resources };
  }

  private syncTargets(): void {
    const live = this.enabled && this.isShown;
    this.blocker.enabled = live;
    this.nextButton.visible = this.hasNext;
    this.nextButton.setEnabled(live && this.hasNext);
    this.chevronButton.setEnabled(live && !!this.current.detail);
  }
}
