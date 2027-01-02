// Text in the scene. On a 3D display the DOM is seen by one eye only, so all text is drawn into a
// canvas texture on a plane. Redraws only when the text changes.
import * as THREE from 'three';
import { COLORS } from './theme.ts';
import { VisualResources } from './resources.ts';
import { useKitFont, watchKitText } from './kit-font.ts';
import { defaultTheme, onCapColor, registerVisualStyle, resolveUiKitTheme, setVisualComposition, styleMesh, type ThemeOptions, type UiKitThemeSelection } from './visual-theme.ts';
import { tintCapGlyph } from './cap-ink.ts';

export interface LabelOptions extends ThemeOptions {
  /** font size in metres */
  size?: number;
  color?: string;
  /** `onCap`: drawn on a control body, in the theme's ink for it (ignored with an explicit `color`). */
  /** `onCap`: ink on a control body; `muted`: secondary text such as a status line. Both follow the theme. */
  tone?: 'onCap' | 'muted';
  weight?: number;
  align?: 'left' | 'center' | 'right';
  /** extra space between letters, in ems (0.12 for small uppercase labels); default 0 */
  tracking?: number;
  /** draw the text in capitals (the given text is kept as is) */
  uppercase?: boolean;
  /** distance between lines, in ems (default 1.3) */
  lineHeight?: number;
}

const FONT_PX = 64;  // canvas pixels per font size (about 2x the panel's pixel density)

/** Breaks `text` into lines no wider than `width` metres at `size` (font size in metres); '\n' always breaks. */
export function wrapText(text: string, width: number, size: number, family = 'system-ui, sans-serif', weight = 400): string[] {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `${weight} ${FONT_PX}px ${family}`;
  const fits = (line: string) => ctx.measureText(line).width * (size / FONT_PX) <= width;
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

/** The width in metres of `text` drawn at font size `size` (no wrapping). */
export function measureText(text: string, size: number, family = 'system-ui, sans-serif', weight = 400): number {
  const ctx = document.createElement('canvas').getContext('2d')!;
  ctx.font = `${weight} ${FONT_PX}px ${family}`;
  return ctx.measureText(text).width * (size / FONT_PX);
}

export class Label extends THREE.Object3D {
  private readonly canvas = document.createElement('canvas');
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly o: Required<Omit<LabelOptions, 'theme' | 'tone'>>;
  /** the text as given (before `uppercase`) */
  get value(): string { return this.text; }
  private theme = defaultTheme;
  get themeId(): string { return this.theme.id; }
  private text = '';
  private color: string;
  private explicitColor?: string;
  private readonly resources = new VisualResources();
  private readonly unwatch: () => void;

  private readonly options: LabelOptions;
  private readonly buttonCap: boolean;
  constructor(text: string, options: LabelOptions = {}, buttonCap = false) {
    super();
    this.buttonCap = buttonCap;
    this.userData.ambientOcclusion = false;
    this.options = options;
    this.o = { size: 0.011, weight: 600, align: 'center', tracking: 0, uppercase: false, lineHeight: 1.3, ...options, color: options.color ?? (options.tone === 'onCap' ? onCapColor(defaultTheme) : options.tone === 'muted' ? COLORS.muted : COLORS.text) };
    this.color = this.o.color;
    this.explicitColor = options.color;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.mesh = styleMesh(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false })), 'label', { shape: 'plane', args: [1, 1] });
    registerVisualStyle(this, { prepare: theme => ({ commit: () => {
      const weight = this.options.weight ?? theme.typography.weight;
      const color = this.explicitColor ?? (this.options.tone === 'onCap' ? onCapColor(theme) : this.options.tone === 'muted' ? theme.colors.muted : theme.typography.color);
      const maskChanged = this.buttonCap && (this.theme.colors.onCapPressed !== undefined) !== (theme.colors.onCapPressed !== undefined);
      const redraw = maskChanged || this.theme.typography.family !== theme.typography.family || this.o.weight !== weight || this.color !== color;
      this.theme = theme; this.o.weight = weight;
      if (redraw) this.draw(this.text, color, true);
    }, discard() {} }) });
    this.mesh.raycast = () => {};  // text never takes the mouse from the control under it
    this.add(this.mesh);
    // Drawn again once the font's real face has loaded (kit-font.ts): a first draw may use a fallback face.
    this.unwatch = watchKitText(this);
    // Forced: an empty label still sizes its plane to its (tiny) canvas, or it stays a one-metre plane until it first has text.
    this.draw(text, this.color, true);
    this.resources.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  setTheme(theme: UiKitThemeSelection): void { if (resolveUiKitTheme(theme) !== this.theme) this.resources.setTheme(theme); }

  dispose(): void { this.unwatch(); this.resources.dispose(); this.removeFromParent(); }

  /** Anchors the text at its centre (the default), left edge or right edge. */
  setAlign(align: 'left' | 'center' | 'right'): void {
    if (this.o.align === align) return;
    this.o.align = align;
    this.draw(this.text, this.color, true);
  }

  /** Draws the text again with the same content (its font's face arrived). */
  redrawText(): void { this.draw(this.text, this.color, true); }

  set(text: string, color?: string): void {
    if (color !== undefined) this.explicitColor = color;
    this.draw(text, color ?? this.color);
  }

  private draw(text: string, color: string, force = false): void {
    if (!force && text === this.text && color === this.color) return;
    this.text = text;
    this.color = color;
    const ctx = this.canvas.getContext('2d')!;
    const font = `${this.o.weight} ${FONT_PX}px ${this.theme.typography.family}`;
    useKitFont(this.theme.typography.family);
    ctx.font = font;
    const lines = (this.o.uppercase ? text.toUpperCase() : text).split('\n');
    const lineH = FONT_PX * this.o.lineHeight, track = this.o.tracking * FONT_PX;
    // Tracked text is set letter by letter (canvas letterSpacing is not available everywhere).
    const measure = (line: string) => track ? [...line].reduce((sum, ch) => sum + ctx.measureText(ch).width, 0) + track * Math.max(0, [...line].length - 1) : ctx.measureText(line).width;
    const width = Math.max(1, ...lines.map(measure)) + 8;
    this.canvas.width = Math.ceil(width);
    this.canvas.height = Math.ceil(lineH * lines.length);
    ctx.font = font;  // resizing the canvas resets the context
    ctx.fillStyle = this.buttonCap && this.theme.colors.onCapPressed !== undefined ? '#ffffff' : color;
    ctx.textBaseline = 'middle';
    ctx.textAlign = this.o.align;
    const x = this.o.align === 'left' ? 4 : this.o.align === 'right' ? this.canvas.width - 4 : this.canvas.width / 2;
    lines.forEach((l, i) => {
      const y = lineH * (i + 0.5);
      if (!track) { ctx.fillText(l, x, y); return; }
      ctx.textAlign = 'left';
      let at = this.o.align === 'left' ? x : this.o.align === 'right' ? x - measure(l) : x - measure(l) / 2;
      for (const ch of l) { ctx.fillText(ch, at, y); at += ctx.measureText(ch).width + track; }
    });
    this.texture.dispose();  // new size: let three.js reallocate
    this.texture.needsUpdate = true;
    const m = this.o.size / FONT_PX;  // metres per canvas pixel
    this.mesh.scale.set(this.canvas.width * m, this.canvas.height * m, 1);
    this.mesh.position.x = this.o.align === 'left' ? this.mesh.scale.x / 2 : this.o.align === 'right' ? -this.mesh.scale.x / 2 : 0;
  }

  /** @internal Button animates the colour and coverage of the white glyph mask. */
  setCapInk(ink: THREE.Color, alpha?: number): void { tintCapGlyph(this.mesh, ink, alpha); }

  set opacity(v: number) {
    setVisualComposition(this, { opacity: v });
  }
}
