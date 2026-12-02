// Dialog: a frosted-glass sheet that floats in front of the board (lifted along +z, toward the
// viewer, so a 3D display shows it closer than everything behind it). The background shows through
// blurred, in the style of visionOS panels. It carries a heading, a text and a Close button. While open it is modal:
// only its own controls react, and a finger already behind the raised sheet still finds and presses them.
import * as THREE from 'three';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control } from './control.ts';
import { GlassEdge } from './glass-edge.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, glass, roundedBox } from './theme.ts';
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
  /** 0..1 shows a progress bar, null an indeterminate one; omit for none */
  progress?: number | null;
}

const BAR_W_INSET = 0.05, BAR_H = 0.006;

export class Dialog extends Control {
  isOpen = false;
  readonly closeButton: Button;
  readonly lift: number;
  private readonly sheet: THREE.Group;
  private readonly pane: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private shown = 0;
  private readonly edge: GlassEdge;
  /** the glass itself as a target: it takes the mouse and fingers, so nothing behind the sheet reacts through it */
  private readonly blocker: PokeTarget;
  private readonly offClose: () => void;
  private readonly closable: boolean;
  private readonly body: Label;
  private readonly bar: { root: THREE.Group; fill: THREE.Mesh; width: number } | null;
  private progress: number | null = null;
  private sweep = 0;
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
    this.closable = options.closable ?? true;
    this.closeButton.visible = this.closable;
    if (options.progress !== undefined) this.progress = options.progress === null ? null : THREE.MathUtils.clamp(options.progress, 0, 1);
    this.offClose = this.closeButton.subscribe('click', (e) => this.close(e.source as 'hand' | 'mouse'));
    this.sheet.position.z = this.lift;
    this.add(this.sheet);
    // Its front face is the surface (z 6 mm in the sheet); the Close button stands in front of it and wins.
    this.blocker = this.target(new PokeTarget(this.sheet, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2, top: 0.002, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.visible = false;
    this.blocker.enabled = false;
    this.closeButton.setEnabled(false);
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  override dispose(): void {
    if (this.isOpen) this.interactor?.setModal(null);
    this.offClose();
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

  open(source: 'hand' | 'mouse' | 'code' = 'code'): void {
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

  close(source: 'hand' | 'mouse' | 'code' = 'code'): void {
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

  /** 0..1 fills the bar; null shows it indeterminate. A dialog made without `progress` has no bar. */
  setProgress(value: number | null): void { this.progress = value === null ? null : THREE.MathUtils.clamp(value, 0, 1); }

  update(dt: number): void {
    // Opens by growing and coming forward a little; closes the same way back, then hides.
    this.shown = approach(this.shown, this.isOpen ? 1 : 0, dt, 14);
    if (!this.isOpen && this.shown < 0.02) this.visible = false;
    this.sheet.scale.setScalar(0.9 + 0.1 * this.shown);
    this.sheet.position.z = this.lift - (1 - this.shown) * 0.02;
    this.edge.opacity = this.shown * (this.enabled ? 1 : 0.3);
    this.closeButton.update(dt);
    if (this.bar) {
      // Determinate: filled to the value. Indeterminate: a third-width segment sweeps across.
      const w = this.bar.width, part = this.progress ?? 1 / 3;
      this.sweep = this.progress === null ? (this.sweep + dt * 0.8) % 1 : 0;
      const fillW = Math.max(BAR_H, w * part);
      if (Math.abs(fillW - this.fillBuiltW) > 0.0005) {
        replaceStyledGeometry(this.bar.fill, { shape: 'box', args: [fillW, BAR_H, 0.0012, BAR_H / 2] }, this.theme);
        this.fillBuiltW = fillW;
      }
      this.bar.fill.position.x = this.progress === null ? -w / 2 + fillW / 2 + this.sweep * (w - fillW) : -w / 2 + fillW / 2;
    }
    this.fade(dt);
  }
}

/** Default meshes are independent of modal state, input targets and sounds. */
function dialogVisual(options: DialogOptions, width: number, height: number) {
  const sheet = new THREE.Group();
  const pane = styleMesh(new THREE.Mesh(roundedBox(width, height, 0.006, 0.014, 0.0005), glass()), 'dialogPane', { shape: 'box', args: [width, height, 0.006, 0.014, 0.0005] });
  const film = styleMesh(new THREE.Mesh(roundedBox(width - 0.002, height - 0.002, 0.0005, 0.013), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, depthWrite: false })), 'dialogFilm', { shape: 'box', args: [width - 0.002, height - 0.002, 0.0005, 0.013] });
  film.position.z = 0.0062; film.userData.keepLook = true;
  const edge = new GlassEdge({ width, height, radius: 0.014 }); edge.position.z = 0.0065;
  const heading = new Label(options.title, { size: 0.011, weight: 700 });heading.position.set(0, height / 2 - 0.022, 0.0075);
  const body = new Label(options.text, { size: 0.0072, weight: 500, color: COLORS.text });body.position.set(0, 0.006, 0.0075);
  const closeButton = new Button({ title: '', shape: 'pill', text: options.closeText ?? 'Close' });
  closeButton.title.visible = closeButton.status.visible = false;closeButton.position.set(0, -height / 2 + 0.028, 0.0075);
  setVisualComposition(closeButton, { transparent: true });
  sheet.add(pane, film, edge, heading, body, closeButton);
  let bar: { root: THREE.Group; fill: THREE.Mesh; width: number } | null = null;
  if (options.progress !== undefined) {
    // Under the text; without a Close button it takes the button's place.
    const w = width - BAR_W_INSET * 2, root = new THREE.Group();
    // The slider's track and fill roles, so every theme draws the bar like its slider.
    const track = styleMesh(new THREE.Mesh(roundedBox(w + BAR_H, BAR_H, 0.001, BAR_H / 2), new THREE.MeshStandardMaterial({ color: COLORS.track, roughness: 0.95, metalness: 0 })), 'sliderTrack', { shape: 'box', args: [w + BAR_H, BAR_H, 0.001, BAR_H / 2] });
    const fill = styleMesh(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ color: COLORS.accent })), 'sliderFill', { shape: 'empty', args: [] });
    fill.position.z = 0.0004;
    root.add(track, fill);
    root.position.set(0, options.closable === false ? -height / 2 + 0.028 : -height / 2 + 0.05, 0.0075);
    sheet.add(root);
    bar = { root, fill, width: w };
  }
  return { sheet, pane, edge, closeButton, body, bar };
}
