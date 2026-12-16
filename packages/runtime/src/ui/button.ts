// Button: poke it with a fingertip. The cap follows the finger in, clicks at 60 % of its
// travel and releases below 30 % (the core's press / release rule); once pressed it stays with
// the finger through sideways drift. Two shapes with the same look: a pill with text and a round icon button.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, placeCursor, sourceOf, touchCursor, type InputSource } from './control.ts';
import type { IconNode } from './icon.ts';
import { buttonVisual } from './default-visuals.ts';
import { play } from './sound.ts';
import { approach } from './theme.ts';
import { ON_CAP, onCapColor, type ThemeOptions, type UiKitTheme } from './visual-theme.ts';

export interface ButtonOptions extends ThemeOptions {
  title: string;
  shape: 'pill' | 'round';
  /** text (pill) or glyph (round) on the cap */
  text: string;
  /** round: a Lucide icon on the cap instead of the text (import { ArrowRight } from 'lucide') */
  icon?: IconNode;
  /** icon stroke width in Lucide units = millimetres on the cap (default 2.1; Lucide's own is 2) */
  iconStroke?: number;
}

// Every control rests on one base plane (z = 0): the cap's back sits on it, as the switch track, segmented tray,
// slider track and dial knob do. The face is 17 mm out, as the dial knob's, so buttons stand as deep as the dial; a
// press moves the face in by up to TRAVEL while the back stays on the plane (the cap shortens), so no part ever goes
// behind the base plane. Clicks at 60 % of TRAVEL (2.7 mm).
const CAP_DEPTH = 0.017;
const TRAVEL = 0.0045;
const REST = 0;  // the cap's back at rest: on the base plane

const capInks = new WeakMap<UiKitTheme, { rest: THREE.Color; pressed: THREE.Color }>();
let inkContext: CanvasRenderingContext2D | null = null;
function cssInk(style: string, fallback: THREE.Color): THREE.Color {
  // Use the same CSS parser as the glyph canvases, including modern rgb() and other colour spaces.
  const ctx = inkContext ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  if (!ctx) return fallback;
  ctx.fillStyle = fallback.getStyle();
  ctx.fillStyle = style;
  if (/^#[\da-f]{6}$/i.test(ctx.fillStyle)) return new THREE.Color(ctx.fillStyle);
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
}
function capInkEndpoints(theme: UiKitTheme, pressed: string) {
  let inks = capInks.get(theme);
  if (!inks) {
    const rest = cssInk(onCapColor(theme), new THREE.Color(ON_CAP));
    inks = { rest, pressed: cssInk(pressed, rest) };
    capInks.set(theme, inks);
  }
  return inks;
}

export class Button extends Control {
  clicks = 0;
  private readonly cap: THREE.Group;
  private readonly capMaterial: THREE.MeshStandardMaterial;
  private readonly glyph: ReturnType<typeof buttonVisual>['glyph'];
  private readonly ink = new THREE.Color();
  private inkTravel = 0;
  private readonly poke: PokeTarget;
  private readonly cursor = touchCursor();
  private readonly top = REST + CAP_DEPTH;
  private shown = 0;
  private hover = 0;

  constructor(options: ButtonOptions) {
    const pill = options.shape === 'pill';
    const w = pill ? 0.07 : 0.05, h = pill ? 0.028 : 0.05;
    super(options.title, -h / 2 - 0.016);
    const visual = buttonVisual(options, w, h, CAP_DEPTH, REST);
    this.cap = visual.cap;
    this.capMaterial = visual.capMaterial;
    this.glyph = visual.glyph;
    this.add(visual.base, this.cap, this.cursor);
    // The visible outline; the core adds its poke margin (1 cm) around it.
    const inside = pill
      ? (x: number, y: number) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2
      : (x: number, y: number) => Math.hypot(x, y) < w / 2;
    this.poke = this.target(new PokeTarget(this, { inside, top: this.top, travel: TRAVEL }));
    this.listen(this.poke, (e) => {
      if (e.type === 'start') this.click(sourceOf(e.source));
      else if (e.type === 'end') { play('release'); this.emit('release', { source: sourceOf(e.source) }); }
    });
    this.status.set('Clicks: 0');
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  update(dt: number): void {
    const s = this.poke.state;
    // The cap tracks the finger 1:1 (it must never lag behind a fingertip); easing only on the way back.
    const depth = this.enabled ? s.depth : 0;
    this.shown = depth > this.shown ? depth : approach(this.shown, depth, dt);
    // Hover alone does not tint ink. On release, follow the return even if a finger still touches the cap.
    this.inkTravel = this.enabled && s.held ? this.shown : Math.min(this.shown, approach(this.inkTravel, 0, dt));
    this.cap.position.z = REST;
    this.cap.scale.z = (CAP_DEPTH - this.shown) / CAP_DEPTH;
    const hoverTarget = this.enabled ? Math.max(s.proximity, s.mouseOver || s.rayOver ? 0.6 : 0) : 0;
    this.hover = approach(this.hover, hoverTarget, dt);
    this.refreshTheme();
    placeCursor(this.cursor, this.poke, this.top - this.shown, this.enabled);
    this.fade(dt);
  }

  protected refreshTheme(): void {
    const colors = this.theme.colors, pressed = this.poke.state.held;
    this.capMaterial.color.set(colors.cap).lerp(new THREE.Color(colors.accent), pressed ? 0.55 : this.hover * 0.25);
    this.capMaterial.emissive.set(colors.accent).multiplyScalar(pressed ? 0.25 : this.hover * 0.08);
    if (colors.onCapPressed !== undefined) {
      const { rest, pressed } = capInkEndpoints(this.theme, colors.onCapPressed);
      this.glyph.setCapInk(this.ink.copy(rest).lerp(pressed, this.inkTravel / TRAVEL));
    }
    this.fade(0);
  }

  private click(source: InputSource): void {
    this.clicks++;
    play('press');
    this.status.set(`Clicks: ${this.clicks}`);
    this.emit('click', { source });
  }
}
