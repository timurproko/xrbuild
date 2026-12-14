// GlassCard: a block for an app's content on the Board's own surface (the theme's 'board' role: the frosted, tinted
// window in Glass, the slate panel in Classic), with the kit's type: a bold title, a regular body (wrapped to the card)
// and up to three of the kit's pill buttons along its bottom. Not modal and not lifted: it is a panel of the scene,
// placed by the app. Actions emit 'action' with their index and text; the card takes input so nothing behind it reacts
// through it. Three.js objects: drawn in both eyes of a 3D display.
import * as THREE from 'three';
import { PokeTarget, type Interactor } from '../index.ts';
import { Button } from './button.ts';
import { Control } from './control.ts';
import { wrapText } from './guide-bar.ts';
import { Label } from './label.ts';
import { onKitFontChange } from './kit-font.ts';
import { withFrost, type Frost } from './frost.ts';
import { material, roundedBox } from './theme.ts';
import { defaultTheme, replaceStyledGeometry, setVisualComposition, styleMesh, type ThemeOptions } from './visual-theme.ts';

export interface GlassCardOptions extends ThemeOptions {
  title: string;
  /** body text; '\n' starts a new paragraph, long lines wrap to the card */
  text: string;
  /** action button texts, left to right (at most three); the last is the primary one */
  actions?: string[];
  /** card width, metres (default 0.3); its height follows its content unless `height` is given */
  width?: number;
  height?: number;
  /** how frosted the glass is in glass themes (blur and tint behind text); default: setDefaultFrost's, 'regular' */
  frost?: Frost;
}

/** Type scale (the kit's family, the theme's light text): a bold title over a regular body with a comfortable leading. */
export const CARD_TYPE = Object.freeze({ title: 0.0155, titleWeight: 700, body: 0.0095, bodyWeight: 400, lineHeight: 1.42 });
/** The Board's depth and corner radius; 24 mm padding (an 8 mm grid); the kit's 70 x 28 mm pill buttons. */
const PAD = 0.024, RADIUS = 0.014, DEPTH = 0.006, TITLE_GAP = 0.01, ACTIONS_H = 0.028, ACTIONS_GAP = 0.02, ACTION_W = 0.07, ACTION_SPACE = 0.012;

export class GlassCard extends Control {
  readonly width: number;
  /** the card's height: the given `height`, or as tall as its content (it grows when the body wraps to more lines) */
  height: number;
  readonly actions: Button[];
  private readonly minHeight: number;
  private readonly pane: THREE.Mesh;
  private readonly heading: Label;
  private readonly body: Label;
  private readonly blocker: PokeTarget;
  private readonly offActions: (() => void)[];
  private text: string;
  private readonly offFont: () => void;

  constructor(options: GlassCardOptions) {
    super(options.title, 0);
    this.title.visible = this.status.visible = false;  // the card shows its own heading
    const w = this.width = options.width ?? 0.3;
    const labels = (options.actions ?? []).slice(0, 3);
    this.minHeight = options.height ?? 0;
    const lines = this.wrap(options.text, defaultTheme.typography.family);
    const h = this.height = this.heightFor(lines.length, labels.length);
    // The Board's surface, built as Board builds it, so every theme draws the card exactly as it draws a Board.
    this.pane = styleMesh(new THREE.Mesh(roundedBox(w, h, DEPTH, RADIUS), withFrost(material('#1c222b', { roughness: 0.72, metalness: 0.03 }), options.frost)), 'board', { shape: 'box', args: [w, h, DEPTH, RADIUS] });
    this.heading = new Label(options.title, { size: CARD_TYPE.title, weight: CARD_TYPE.titleWeight, align: 'left' });
    this.body = new Label(lines.join('\n'), { size: CARD_TYPE.body, weight: CARD_TYPE.bodyWeight, align: 'left', lineHeight: CARD_TYPE.lineHeight });
    this.actions = labels.map((text) => {
      const button = new Button({ title: '', shape: 'pill', text });
      button.title.visible = button.status.visible = false;
      setVisualComposition(button, { transparent: true });
      return button;
    });
    this.place(lines.length);
    this.add(this.pane, this.heading, this.body, ...this.actions);
    // The card's whole surface takes input (it reads the current height, so a card that grew still blocks).
    this.blocker = this.target(new PokeTarget(this, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < this.height / 2, top: DEPTH, travel: 0.004 }));
    this.blocker.tuning = { pokeMargin: 0 };
    this.offActions = this.actions.map((button, index) => button.subscribe('click', (e) => this.emit('action', { index, text: labels[index], source: e.source })));
    this.visuals.capture(this);
    this.text = options.text;
    // Lines were measured with the face the page had then; once the real face arrives they are wrapped again.
    this.offFont = onKitFontChange(() => this.setText(this.text));
    if (options.theme) this.setTheme(options.theme);
  }

  /**
   * Replaces the body text, wrapped to the card. A card without a fixed `height` grows or shrinks to the new number of
   * lines (also when the kit's face arrives and the text wraps differently): the pane, the text and the actions move.
   */
  setText(text: string): void {
    this.text = text;
    const lines = this.wrap(text, this.theme.typography.family);
    this.body.set(lines.join('\n'));
    const h = this.heightFor(lines.length, this.actions.length);
    if (Math.abs(h - this.height) > 1e-6) {
      this.height = h;
      replaceStyledGeometry(this.pane, { shape: 'box', args: [this.width, h, DEPTH, RADIUS] }, this.theme);
    }
    this.place(lines.length);
  }

  private wrap(text: string, family: string): string[] { return wrapText(text, this.width - 2 * PAD, CARD_TYPE.body, family, CARD_TYPE.bodyWeight); }

  private heightFor(lines: number, actions: number): number {
    const content = PAD + CARD_TYPE.title * 1.3 + TITLE_GAP + lines * CARD_TYPE.body * CARD_TYPE.lineHeight + (actions ? ACTIONS_GAP + ACTIONS_H : 0) + PAD;
    return Math.max(this.minHeight, content);
  }

  /** Left-aligned text block from the top padding (the heading's line, then the body's); actions right-aligned along the bottom, the primary (last) at the right edge. */
  private place(lines: number): void {
    const w = this.width, h = this.height, face = DEPTH + 0.0015, left = -w / 2 + PAD, top = h / 2 - PAD;
    const bodyH = lines * CARD_TYPE.body * CARD_TYPE.lineHeight;
    this.heading.position.set(left, top - CARD_TYPE.title * 1.3 / 2, face);
    this.body.position.set(left, top - CARD_TYPE.title * 1.3 - TITLE_GAP - bodyH / 2, face);
    const n = this.actions.length;
    this.actions.forEach((button, i) => button.position.set(w / 2 - PAD - ACTION_W / 2 - (n - 1 - i) * (ACTION_W + ACTION_SPACE), -h / 2 + PAD + ACTIONS_H / 2, DEPTH));
  }

  override dispose(): void { this.offFont(); for (const off of this.offActions) off(); super.dispose(); for (const button of this.actions) button.dispose(); }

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
    for (const button of this.actions) button.update(dt);
    this.refreshTheme();
  }

  protected refreshTheme(): void {
    const ink = this.theme.typography.color;
    this.heading.set(this.heading.value, ink); this.body.set(this.body.value, ink);
    this.fade(0);
  }
}
