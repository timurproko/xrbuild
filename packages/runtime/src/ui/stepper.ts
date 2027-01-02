// Stepper: a whole number with a minus key and a plus key on either side, kept inside a range.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, placeCursor, sourceOf, touchCursor, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, material } from './theme.ts';
import type { ThemeOptions } from './visual-theme.ts';

const W = 0.1, H = 0.034, KEY = 0.025, REST = 0.004;

export class Stepper extends Control {
  value: number;
  readonly min: number;
  readonly max: number;
  private readonly valueLabel: Label;
  private readonly keys: Array<{ cap: THREE.Group; material: THREE.MeshStandardMaterial; direction: number; poke: PokeTarget; cursor: ReturnType<typeof touchCursor>; hover: number }>;

  constructor(title: string, value: number, min: number, max: number, options: ThemeOptions = {}) {
    super(title, -H / 2 - 0.016);
    this.min = Math.round(min); this.max = Math.max(this.min, Math.round(max));
    this.value = Math.min(this.max, Math.max(this.min, Math.round(value)));
    this.add(boxVisual('segmentWell', W, H, 0.004, H / 2, material(COLORS.well)));
    this.valueLabel = new Label(String(this.value), { size: 0.012, weight: 700 }); this.valueLabel.position.z = 0.0046;
    this.add(this.valueLabel);
    this.keys = [-1, 1].map(direction => {
      const x = direction * (W / 2 - 0.017);
      const keyMaterial = material(COLORS.accent, { roughness: 0.42 });
      const cap = new THREE.Group();
      const glyph = new Label(direction < 0 ? '−' : '+', { size: 0.014, weight: 600, color: '#ffffff' }); glyph.position.z = 0.0104;
      cap.add(boxVisual('segmentCap', KEY, KEY, 0.01, KEY / 2, keyMaterial), glyph); cap.position.set(x, 0, REST);
      const cursor = touchCursor();
      this.add(cap, cursor);
      const poke = this.target(new PokeTarget(this, { inside: (px, py) => Math.hypot(px - x, py) < 0.016, centre: new THREE.Vector2(x, 0), top: 0.014, travel: 0.005 }));
      this.listen(poke, e => { if (e.type === 'start') this.set(this.value + direction, sourceOf(e.source)); });
      return { cap, material: keyMaterial, direction, poke, cursor, hover: 0 };
    });
    this.showStatus();
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  /** Moves to `v` (rounded, kept in the range) and raises `change` `{ value, source }` when it differs. */
  set(v: number, source: InputSource | 'code' | 'voice' = 'code'): void {
    if (source !== 'code' && source !== 'voice' && !this.enabled) return;
    const next = Math.min(this.max, Math.max(this.min, Math.round(v)));
    if (next === this.value) return;
    this.value = next;
    this.valueLabel.set(String(next));
    this.showStatus();
    if (source !== 'code' && source !== 'voice') play('press');
    this.emit('change', { value: next, source });
  }

  private showStatus(): void { this.status.set(`Value: ${this.value}`); }

  update(dt: number): void {
    const colors = this.theme.colors, live = new THREE.Color(colors.selected ?? colors.accent);
    for (const key of this.keys) {
      const s = key.poke.state, can = this.enabled && (key.direction < 0 ? this.value > this.min : this.value < this.max);
      key.hover = approach(key.hover, can && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
      key.material.color.set(can ? live : colors.capDark).lerp(new THREE.Color(colors.accent), key.hover * 0.5);
      key.cap.position.z = REST - (can && s.held ? 0.003 : 0);
      placeCursor(key.cursor, key.poke, REST + 0.0104, can);
    }
    this.fade(dt);
  }
}
