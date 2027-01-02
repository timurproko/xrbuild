// Swatches: round colour chips in a capsule tray, one picked. The picked chip wears a ring; each chip has a spoken label
// (its name), shown as the status line and the name Voice Assistant hears.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, placeCursor, sourceOf, touchCursor, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { play } from './sound.ts';
import { COLORS, approach, material, roundedDisc } from './theme.ts';
import { styleMesh, type ThemeOptions } from './visual-theme.ts';

export interface SwatchItem {
  /** What the app keeps (and Voice Assistant says back): stable, whatever the label's language. */
  value: string;
  /** The colour's name, spoken and shown. */
  label: string;
  /** The chip's colour, `#rrggbb`. */
  color: string;
}

const R = 0.0105, GAP = 0.0075, PAD = 0.006, HEIGHT = 0.036, DEPTH = 0.008;

export class Swatches extends Control {
  index: number;
  readonly items: readonly SwatchItem[];
  readonly width: number;
  private readonly chips: Array<{ cap: THREE.Mesh; ring: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>; poke: PokeTarget; cursor: ReturnType<typeof touchCursor>; hover: number; picked: number }>;

  constructor(title: string, items: readonly SwatchItem[], index = 0, options: ThemeOptions = {}) {
    super(title, -HEIGHT / 2 - 0.016);
    this.items = items;
    this.index = index;
    const width = this.width = items.length * R * 2 + Math.max(0, items.length - 1) * GAP + PAD * 2;
    this.add(boxVisual('segmentWell', width, HEIGHT, 0.004, HEIGHT / 2, material(COLORS.well)));
    this.chips = items.map((item, i) => {
      const x = -width / 2 + PAD + R + i * (R * 2 + GAP);
      // The chip's colour is the app's own, so every theme draws it as given; the mark roles are the themes' flat, unrestyled ones.
      const cap = styleMesh(new THREE.Mesh(roundedDisc(R, DEPTH), material(item.color, { roughness: 0.32, metalness: 0.08 })), 'touchCursor', { shape: 'roundedDisc', args: [R, DEPTH] });
      cap.position.set(x, 0, 0.004);
      const ring = styleMesh(new THREE.Mesh(new THREE.RingGeometry(R + 0.0018, R + 0.0034, 48), new THREE.MeshBasicMaterial({ color: COLORS.text, transparent: true, opacity: 0, depthWrite: false })), 'touchCursor', { shape: 'ring', args: [R + 0.0018, R + 0.0034, 48] }, {}, { opacity: true });
      ring.position.set(x, 0, 0.0126); ring.raycast = () => {}; ring.userData.keepLook = true;
      const cursor = touchCursor();
      this.add(cap, ring, cursor);
      const poke = this.target(new PokeTarget(this, { inside: (px, py) => Math.abs(px - x) < R + GAP / 2 && Math.abs(py) < HEIGHT / 2, centre: new THREE.Vector2(x, 0), top: 0.012, travel: 0.005 }));
      this.listen(poke, e => { if (e.type === 'start') this.select(i, sourceOf(e.source)); });
      // A controller's step action moves the pick to the next or previous chip.
      poke.step = d => { const next = Math.min(items.length - 1, Math.max(0, this.index + d)); if (next !== this.index) this.select(next, 'controller'); };
      return { cap, ring, poke, cursor, hover: 0, picked: i === index ? 1 : 0 };
    });
    this.showStatus();
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  select(i: number, source: InputSource | 'code' | 'voice' = 'code'): void {
    if (source !== 'code' && source !== 'voice' && !this.enabled) return;
    if (!Number.isInteger(i) || i < 0 || i >= this.items.length || i === this.index) return;
    this.index = i;
    if (source !== 'code' && source !== 'voice') play('press');
    this.showStatus();
    this.emit('change', { index: i, value: this.items[i].value, source });
  }

  private showStatus(): void { const label = this.items[this.index]?.label ?? ''; this.status.set(this.titleLayout === 'above' ? label : `Selected: ${label}`); }
  protected override titleLayoutChanged(): void { this.showStatus(); }

  update(dt: number): void {
    this.chips.forEach((chip, i) => {
      const s = chip.poke.state;
      chip.hover = approach(chip.hover, this.enabled && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
      chip.picked = approach(chip.picked, i === this.index ? 1 : 0, dt);
      chip.cap.position.z = 0.004 + 0.002 * chip.hover - (this.enabled && s.held ? 0.0015 : 0);
      chip.cap.scale.setScalar(1 + 0.06 * chip.hover);
      chip.ring.material.opacity = chip.picked * 0.95;
      placeCursor(chip.cursor, chip.poke, 0.012, this.enabled);
    });
    this.fade(dt);
  }
}
