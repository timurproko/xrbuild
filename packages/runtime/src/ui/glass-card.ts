// GlassCard: a frosted block for an app's content, in the same glass as the GuideBar and Dialog: a title, a body text
// (wrapped to the card) and up to three action buttons along its bottom. Not modal and not lifted: it is a panel of the
// scene, placed by the app. Actions emit 'action' with their index and text; the card's glass takes input so nothing
// behind it reacts through it. Three.js objects: drawn in both eyes of a 3D display.
import * as THREE from 'three';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control } from './control.ts';
import { GlassEdge } from './glass-edge.ts';
import { wrapText } from './guide-bar.ts';
import { Label } from './label.ts';
import { glass, roundedBox } from './theme.ts';
import { setVisualComposition, styleMesh, type ThemeOptions } from './visual-theme.ts';

export interface GlassCardOptions extends ThemeOptions {
  title: string;
  /** body text; '\n' starts a new paragraph, long lines wrap to the card */
  text: string;
  /** action button texts, left to right (at most three); the last is the primary one */
  actions?: string[];
  /** card width, metres (default 0.3); its height follows its content unless `height` is given */
  width?: number;
  height?: number;
}

/** Type scale shared with the GuideBar: title, body. */
export const CARD_TYPE = Object.freeze({ title: 0.0125, titleWeight: 700, body: 0.0085, bodyWeight: 400, lineHeight: 1.3 });
const PAD = 0.018, RADIUS = 0.02, DEPTH = 0.006, TITLE_GAP = 0.009, ACTIONS_H = 0.028, ACTIONS_GAP = 0.016, ACTION_W = 0.07, ACTION_SPACE = 0.01;

export class GlassCard extends Control {
  readonly width: number;
  readonly height: number;
  readonly actions: Button[];
  private readonly edge: GlassEdge;
  private readonly heading: Label;
  private readonly body: Label;
  private readonly blocker: PokeTarget;
  private readonly offActions: (() => void)[];

  constructor(options: GlassCardOptions) {
    super(options.title, 0);
    this.title.visible = this.status.visible = false;  // the card shows its own heading
    const w = this.width = options.width ?? 0.3;
    const labels = (options.actions ?? []).slice(0, 3);
    const lines = wrapText(options.text, w - 2 * PAD, CARD_TYPE.body);
    const bodyH = lines.length * CARD_TYPE.body * CARD_TYPE.lineHeight;
    const contentH = PAD + CARD_TYPE.title + TITLE_GAP + bodyH + (labels.length ? ACTIONS_GAP + ACTIONS_H : 0) + PAD;
    const h = this.height = Math.max(options.height ?? 0, contentH);
    const pane = styleMesh(new THREE.Mesh(roundedBox(w, h, DEPTH, RADIUS, 0.0005), glass()), 'dialogPane', { shape: 'box', args: [w, h, DEPTH, RADIUS, 0.0005] });
    const film = styleMesh(new THREE.Mesh(roundedBox(w - 0.002, h - 0.002, 0.0005, RADIUS - 0.001), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, depthWrite: false })), 'dialogFilm', { shape: 'box', args: [w - 0.002, h - 0.002, 0.0005, RADIUS - 0.001] });
    film.position.z = DEPTH + 0.0002; film.userData.keepLook = true;
    this.edge = new GlassEdge({ width: w, height: h, radius: RADIUS }); this.edge.position.z = DEPTH + 0.0005;
    const face = DEPTH + 0.0015, left = -w / 2 + PAD, top = h / 2 - PAD;
    // Left-aligned text block: the heading's line, then the body's, from the top padding.
    this.heading = new Label(options.title, { size: CARD_TYPE.title, weight: CARD_TYPE.titleWeight, align: 'left' });
    this.heading.position.set(left, top - CARD_TYPE.title * CARD_TYPE.lineHeight / 2, face);
    this.body = new Label(lines.join('\n'), { size: CARD_TYPE.body, weight: CARD_TYPE.bodyWeight, align: 'left' });
    this.body.position.set(left, top - CARD_TYPE.title * CARD_TYPE.lineHeight - TITLE_GAP - bodyH / 2, face);
    // Actions: pill buttons right-aligned along the bottom, the primary (last) at the right edge.
    this.actions = labels.map((text, i) => {
      const button = new Button({ title: '', shape: 'pill', text });
      button.title.visible = button.status.visible = false;
      setVisualComposition(button, { transparent: true });
      button.position.set(w / 2 - PAD - ACTION_W / 2 - (labels.length - 1 - i) * (ACTION_W + ACTION_SPACE), -h / 2 + PAD + ACTIONS_H / 2, DEPTH);
      return button;
    });
    this.add(pane, film, this.edge, this.heading, this.body, ...this.actions);
    this.blocker = this.target(new PokeTarget(this, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2, top: DEPTH, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.offActions = this.actions.map((button, index) => button.subscribe('click', (e) => this.emit('action', { index, text: labels[index], source: e.source })));
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  /** Replaces the body text (wrapped to the card; the card keeps its size). */
  setText(text: string): void { this.body.set(wrapText(text, this.width - 2 * PAD, CARD_TYPE.body).join('\n')); }

  override dispose(): void { for (const off of this.offActions) off(); super.dispose(); for (const button of this.actions) button.dispose(); }

  attach(object: THREE.Object3D): this;
  attach(interactor: Interactor): this;
  override attach(target: THREE.Object3D | Interactor): this {
    if ('isObject3D' in target) return super.attach(target);
    super.attach(target);
    for (const button of this.actions) button.attach(target);
    return this;
  }

  detach(): void { super.detach(); for (const button of this.actions) button.detach(); }

  setEnabled(v: boolean): void { super.setEnabled(v); for (const button of this.actions) button.setEnabled(v); }

  update(dt: number): void {
    this.edge.opacity = this.enabled ? 1 : 0.3;
    for (const button of this.actions) button.update(dt);
    this.refreshTheme();
  }

  protected refreshTheme(): void {
    const ink = this.theme.typography.color;
    this.heading.set(this.heading.value, ink); this.body.set(this.body.value, ink);
    this.fade(0);
  }
}
