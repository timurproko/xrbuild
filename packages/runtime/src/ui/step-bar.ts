// Step bar: numbered steps in a row. The current one is lit; steps already reached show a check and go back when pressed;
// steps not reached yet stay disabled and ignore input.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, placeCursor, sourceOf, touchCursor, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { Label, measureText } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, material } from './theme.ts';
import { defaultTheme, type ThemeOptions } from './visual-theme.ts';

const STEP_H = 0.022, GAP = 0.004, NAME_SIZE = 0.0074;
const SHEET = '#ffffff';

export interface StepBarOptions extends ThemeOptions {
  /** Once the person is on the last step, no earlier step can be pressed (a finished flow). */
  lockAtEnd?: boolean;
}

export class StepBar extends Control {
  /** The step the person is on. */
  current = 0;
  /** The furthest step reached. Steps up to it can be pressed (but the current one); later ones stay disabled. */
  reached = 0;
  readonly names: readonly string[];
  readonly width: number;
  private readonly steps: Array<{ cap: THREE.Mesh; material: THREE.MeshStandardMaterial; number: Label; name: Label; poke: PokeTarget; cursor: ReturnType<typeof touchCursor>; hover: number; lit: number }>;

  private readonly lockAtEnd: boolean;

  constructor(names: readonly string[], options: StepBarOptions = {}) {
    super('Steps', -STEP_H / 2 - 0.016);
    this.lockAtEnd = options.lockAtEnd === true;
    this.title.visible = this.status.visible = false;
    this.names = names;
    const widths = names.map(name => 0.022 + measureText(name, NAME_SIZE, defaultTheme.typography.family, 600) + 0.012);
    const width = this.width = widths.reduce((a, b) => a + b, 0) + GAP * Math.max(0, names.length - 1);
    let at = -width / 2;
    this.steps = names.map((name, i) => {
      const w = widths[i], x = at + w / 2;
      at += w + GAP;
      const capMaterial = material(COLORS.capDark, { roughness: 0.5 });
      const cap = boxVisual('segmentCap', w, STEP_H, 0.004, STEP_H / 2, capMaterial); cap.position.x = x;
      const number = new Label(String(i + 1), { size: 0.0072, weight: 700 }); number.position.set(x - w / 2 + 0.011, 0, 0.0044);
      const label = new Label(name, { size: NAME_SIZE, weight: 600, align: 'left' }); label.position.set(x - w / 2 + 0.019, 0, 0.0044);
      const cursor = touchCursor();
      this.add(cap, number, label, cursor);
      const poke = this.target(new PokeTarget(this, { inside: (px, py) => Math.abs(px - x) < w / 2 + GAP / 2 && Math.abs(py) < STEP_H / 2, centre: new THREE.Vector2(x, 0), top: 0.004, travel: 0.003 }));
      this.listen(poke, e => { if (e.type === 'start') this.go(i, sourceOf(e.source)); });
      return { cap, material: capMaterial, number, name: label, poke, cursor, hover: 0, lit: 0 };
    });
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
    this.set(0, 0);
  }

  /** Whether step `i` can be pressed: reached, not the one the person is on, and the bar not locked at its end. */
  canGo(i: number): boolean { return Number.isInteger(i) && i >= 0 && i < this.names.length && i <= this.reached && i !== this.current && !(this.lockAtEnd && this.current === this.names.length - 1); }

  /** Goes back to a reached step, as a press does: raises `change` `{ index, source }` and leaves the app to show the step (call `set`). */
  go(i: number, source: InputSource | 'code' | 'voice' = 'code'): void {
    if (!this.canGo(i) || (source !== 'code' && source !== 'voice' && !this.enabled)) return;
    if (source !== 'code' && source !== 'voice') play('press');
    this.emit('change', { index: i, source });
  }

  /** Shows where the person is (`current`) and the furthest step reached. */
  set(current: number, reached: number = current): void {
    this.current = current;
    this.reached = Math.max(reached, current);
    this.paintLabels();
  }

  private paintLabels(): void {
    const colors = this.theme.colors;
    this.steps.forEach((step, i) => {
      const done = i <= this.reached && i !== this.current;
      step.number.set(done ? '✓' : String(i + 1), i === this.current ? SHEET : done ? colors.done : colors.muted);
      step.name.set(this.names[i], i === this.current ? SHEET : i <= this.reached ? colors.text : colors.muted);
    });
  }

  protected override refreshTheme(): void { this.paintLabels(); this.fade(0); }

  update(dt: number): void {
    const colors = this.theme.colors, selected = new THREE.Color(colors.selected ?? colors.accent);
    this.steps.forEach((step, i) => {
      const s = step.poke.state, can = this.enabled && this.canGo(i);
      step.hover = approach(step.hover, can && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
      step.lit = approach(step.lit, i === this.current ? 1 : 0, dt);
      step.material.color.set(i <= this.reached ? colors.capDark : colors.base).lerp(selected, step.lit).lerp(new THREE.Color(colors.accent), step.hover * 0.3 * (1 - step.lit));
      step.cap.position.z = -(can && s.held ? 0.002 : 0);
      placeCursor(step.cursor, step.poke, 0.0062, can);
    });
    this.fade(dt);
  }
}
