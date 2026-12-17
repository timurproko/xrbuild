// Dialog: a frosted-glass sheet that floats in front of the board (lifted along +z, toward the
// viewer, so a 3D display shows it closer than everything behind it). The background shows through
// blurred, in the style of visionOS panels. It carries a heading, a text and a Close button. While open it is modal:
// only its own controls react, and a finger already behind the raised sheet still finds and presses them.
import type { Frost } from './frost.ts';
import { DIALOG_CHROME, dialogProgress, dialogScale, dialogSurface } from './dialog-chrome.ts';
import { FROSTED_SHEET, frostedDialogTheme } from './frosted-dialog-style.ts';
import * as THREE from 'three';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control, type InputSource } from './control.ts';
import type { GlassEdge } from './glass-edge.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { COLORS, roundedBox } from './theme.ts';
import { replaceStyledGeometry, setVisualComposition, styleMesh, type ThemeOptions } from './visual-theme.ts';

export interface DialogOptions extends ThemeOptions {
  title: string;
  /** body text; '\n' starts a new line */
  text: string;
  width?: number;
  height?: number;
  /** how far in front of the dialog's own position the sheet floats, metres */
  lift?: number;
  closeText?: string;
  /** false: no Close button, the app closes it (a loading sheet). Default true. */
  closable?: boolean;
  /** 0..1 shows a bar filled from its left edge; null shows a round spinner (progress unknown); omit for neither */
  progress?: number | null;
  /** how frosted the glass is in glass themes (blur and tint behind text); default: setDefaultFrost's, 'regular' */
  frost?: Frost;
  /** Use the pale, raised glass settings-sheet treatment. */
  appearance?: 'frosted-settings';
  /** Optional heading font size in metres (the default comes from the chosen appearance). */
  headingSize?: number;
}

const BAR_W_INSET = 0.05, BAR_H = 0.006;
/** The spinner: a faint ring with an accent arc turning on it, about a button's height across. */
const SPIN_R = 0.009, SPIN_W = 0.0022, SPIN_ARC = Math.PI * 0.6, SPIN_TURN = Math.PI * 2 * 1.1;

export class Dialog extends Control {
  isOpen = false;
  readonly closeButton: Button;
  readonly lift: number;
  private readonly sheet: THREE.Group;
  private readonly pane: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private shown = 0;
  /** The Kit's shared reveal/dismiss progress; foreground surfaces can follow the same transition. */
  get reveal(): number { return this.shown; }
  private readonly edge: GlassEdge;
  /** the glass itself as a target: it takes the mouse and fingers, so nothing behind the sheet reacts through it */
  private readonly blocker: PokeTarget;
  private readonly offClose: () => void;
  private readonly closable: boolean;
  private readonly body: Label;
  private readonly bar: { root: THREE.Group; fill: THREE.Mesh; width: number } | null;
  private readonly spinner: { root: THREE.Group; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; arc: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> } | null;
  private progress: number | null = null;
  /** width the fill geometry was built for (rebuilt, not stretched: stretching flattens its round ends) */
  private fillBuiltW = 0;

  constructor(options: DialogOptions) {
    super(options.title, 0);
    this.title.visible = this.status.visible = false;  // the dialog shows its own heading
    const w = options.width ?? 0.2, h = options.height ?? 0.12;
    this.lift = options.lift ?? 0.07;
    const visual = dialogVisual(options, w, h);
    this.sheet = visual.sheet;
    this.pane = visual.pane;
    this.edge = visual.edge;
    this.closeButton = visual.closeButton;
    this.body = visual.body;
    this.bar = visual.bar;
    this.spinner = visual.spinner;
    this.closable = options.closable ?? true;
    this.closeButton.visible = this.closable;
    if (options.progress !== undefined) this.progress = options.progress === null ? null : THREE.MathUtils.clamp(options.progress, 0, 1);
    this.offClose = this.closeButton.subscribe('click', (e) => this.close(e.source as InputSource));
    this.sheet.position.z = this.lift;
    this.add(this.sheet);
    // Its front face is the surface (z 6 mm in the sheet); the Close button stands in front of it and wins.
    this.blocker = this.target(new PokeTarget(this.sheet, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2, top: 0.002, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.visible = false;
    this.blocker.enabled = false;
    this.closeButton.setEnabled(false);
    this.visuals.capture(this);
    if (options.theme || options.appearance) this.setTheme(options.theme ?? frostedDialogTheme);
  }

  override dispose(): void {
    if (this.isOpen) this.interactor?.setModal(null);
    this.offClose();
    // The spinner's meshes are its own, not theme visuals.
    if (this.spinner) for (const mesh of [this.spinner.ring, this.spinner.arc]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    super.dispose();
    this.closeButton.dispose();
  }

  attach(object: THREE.Object3D): this;
  attach(interactor: Interactor): this;
  override attach(target: THREE.Object3D | Interactor): this {
    if ('isObject3D' in target) return super.attach(target);
    super.attach(target);
    this.closeButton.attach(target);
    if (this.isOpen) target.setModal(this);
    return this;
  }

  detach(): void {
    if (this.isOpen) this.interactor?.setModal(null);
    super.detach();
    this.closeButton.detach();
  }

  open(source: InputSource | 'code' = 'code'): void {
    if (this.isOpen) return;
    this.isOpen = true;
    this.visible = true;
    this.blocker.enabled = this.enabled;
    this.closeButton.setEnabled(this.enabled && this.closable);
    // Modal: only the dialog's own controls take input while it is open.
    this.interactor?.setModal(this);
    if (source !== 'code') play('on');
    this.emit('open', { source });
  }

  close(source: InputSource | 'code' = 'code'): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.blocker.enabled = false;
    this.closeButton.setEnabled(false);
    this.interactor?.setModal(null);
    if (source !== 'code') play('off');
    this.emit('close', { source });
  }

  setEnabled(v: boolean): void {
    super.setEnabled(v);
    this.blocker.enabled = v && this.isOpen;
    this.closeButton.setEnabled(v && this.isOpen && this.closable);
  }

  /** Replaces the body text ('
' starts a new line). */
  setText(text: string): void { this.body.set(text); }

  /** 0..1 fills the bar from its left edge; null shows the spinner instead. A dialog made without `progress` has neither. */
  setProgress(value: number | null): void { this.progress = value === null ? null : THREE.MathUtils.clamp(value, 0, 1); }

  update(dt: number): void {
    // Opens by growing and coming forward a little; closes the same way back, then hides.
    this.shown = dialogProgress(this.shown, this.isOpen ? 1 : 0, dt);
    // End the approach at the actual rest position so a consumer can arm input only once the geometry stops.
    if (this.isOpen && this.shown >= 1 - DIALOG_CHROME.hidden) this.shown = 1;
    if (!this.isOpen && this.shown < DIALOG_CHROME.hidden) this.visible = false;
    this.sheet.scale.setScalar(dialogScale(this.shown));
    this.sheet.position.z = this.lift - (1 - this.shown) * 0.02;
    this.edge.opacity = this.shown * (this.enabled ? 1 : 0.3);
    this.closeButton.update(dt);
    if (this.bar && this.spinner) {
      // Known progress: the bar, filled from its left edge (empty at 0). Unknown: the spinner turns instead.
      const known = this.progress !== null;
      this.bar.root.visible = known; this.spinner.root.visible = !known;
      if (known) {
        const w = this.bar.width, fillW = this.progress! * w;
        this.bar.fill.visible = fillW > 0;
        // Never narrower than its round ends; it grows from the track's left end.
        const builtW = Math.max(BAR_H, fillW);
        if (fillW > 0 && Math.abs(builtW - this.fillBuiltW) > 0.0005) {
          replaceStyledGeometry(this.bar.fill, { shape: 'box', args: [builtW, BAR_H, 0.0012, BAR_H / 2] }, this.theme);
          this.fillBuiltW = builtW;
        }
        this.bar.fill.position.x = -w / 2 + this.fillBuiltW / 2;
      } else {
        this.spinner.arc.rotation.z -= dt * SPIN_TURN;
        const colors = this.theme.colors;
        this.spinner.arc.material.color.set(colors.accent); this.spinner.ring.material.color.set(colors.track);
      }
    }
    this.fade(dt);
  }
}

/** Default meshes are independent of modal state, input targets and sounds. */
function dialogVisual(options: DialogOptions, width: number, height: number) {
  const sheet = new THREE.Group();
  const raised = options.appearance === 'frosted-settings' ? FROSTED_SHEET : undefined;
  const { pane, film, edge } = dialogSurface(width, height, options.frost, raised);
  const { headingSize, headingWeight, headingInset, actionInset, face } = DIALOG_CHROME;
  if (raised) { pane.position.z = raised.paneZ; edge.position.z = raised.rimZ; film.visible = false; }
  const heading = new Label(options.title, { size: options.headingSize ?? raised?.titleSize ?? headingSize, weight: raised?.titleWeight ?? headingWeight });
  heading.position.set(0, height / 2 - (raised?.titleInset ?? headingInset), raised?.faceZ ?? face);
  const body = new Label(options.text, { size: 0.0072, weight: 500, color: COLORS.text }); body.position.set(0, 0.006, face);
  const closeButton = new Button({ title: '', shape: 'pill', text: options.closeText ?? 'Close' });
  closeButton.title.visible = closeButton.status.visible = false; closeButton.position.set(0, -height / 2 + actionInset, face);
  setVisualComposition(closeButton, { transparent: true });
  sheet.add(pane, film, edge, heading, body, closeButton);
  let bar: { root: THREE.Group; fill: THREE.Mesh; width: number } | null = null;
  let spinner: { root: THREE.Group; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; arc: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> } | null = null;
  if (options.progress !== undefined) {
    // Under the text; without a Close button it takes the button's place.
    const y = options.closable === false ? -height / 2 + actionInset : -height / 2 + .05;
    const w = width - BAR_W_INSET * 2, root = new THREE.Group();
    // The slider's track and fill roles, so every theme draws the bar like its slider. The fill starts at the track's left end.
    const track = styleMesh(new THREE.Mesh(roundedBox(w, BAR_H, 0.001, BAR_H / 2), new THREE.MeshStandardMaterial({ color: COLORS.track, roughness: 0.95, metalness: 0 })), 'sliderTrack', { shape: 'box', args: [w, BAR_H, 0.001, BAR_H / 2] });
    const fill = styleMesh(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: COLORS.accent })), 'sliderFill', { shape: 'empty', args: [] });
    fill.position.z = 0.0004;
    root.add(track, fill);
    root.position.set(0, y, face);
    sheet.add(root);
    bar = { root, fill, width: w };
    // The spinner: flat in the theme's track and accent colours (a theme's shapes would not keep it a ring).
    const spin = new THREE.Group(), flat = (color: string, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false });
    const ring = new THREE.Mesh(new THREE.RingGeometry(SPIN_R - SPIN_W, SPIN_R, 48), flat(COLORS.track, 0.9));
    const arc = new THREE.Mesh(new THREE.RingGeometry(SPIN_R - SPIN_W, SPIN_R, 24, 1, 0, SPIN_ARC), flat(COLORS.accent, 1));
    arc.position.z = 0.0003;
    ring.userData.keepLook = arc.userData.keepLook = true;
    spin.add(ring, arc); spin.position.set(0, y, face); spin.visible = false;
    sheet.add(spin);
    spinner = { root: spin, ring, arc };
  }
  return { sheet, pane, edge, closeButton, body, bar, spinner };
}
