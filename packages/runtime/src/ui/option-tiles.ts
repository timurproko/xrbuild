// Option tiles: large cards that each show a model turning slowly, a name and a caption; the picked card gets a ring and a
// check. The models are the app's own objects, borrowed: the control turns and scales them but never disposes them.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, placeCursor, sourceOf, touchCursor, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { ringGeometry, type BodyBounds } from './highlight.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, material, roundedDisc } from './theme.ts';
import { styleMesh, type ThemeOptions } from './visual-theme.ts';

export interface OptionTile {
  value: string;
  /** The name under the model, spoken and shown. */
  label: string;
  caption: string;
  /** Any scene object, about 6 cm across; the tile places and turns it. */
  model: THREE.Object3D;
}

const W = 0.135, H = 0.19, GAP = 0.018;

export class OptionTiles extends Control {
  /** The picked tile, or -1 while none is. */
  index: number;
  readonly items: readonly OptionTile[];
  readonly width: number;
  readonly height = H;
  private readonly tiles: Array<{ group: THREE.Group; ring: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>; check: THREE.Group; badge: THREE.Mesh; model: THREE.Object3D; poke: PokeTarget; cursor: ReturnType<typeof touchCursor>; hover: number; picked: number; spin: number }>;

  constructor(title: string, items: readonly OptionTile[], index = -1, options: ThemeOptions = {}) {
    super(title, -H / 2 - 0.016);
    this.items = items;
    this.index = index;
    const width = this.width = items.length * W + Math.max(0, items.length - 1) * GAP;
    this.tiles = items.map((item, i) => {
      const x = -width / 2 + W / 2 + i * (W + GAP);
      const group = new THREE.Group(); group.position.x = x;
      const slab = boxVisual('fieldWell', W, H, 0.008, 0.012, material(COLORS.base, { roughness: 0.6, metalness: 0.04 }));
      const outline = () => ringGeometry(W + 0.006, H + 0.006, 0.015, 0.0022);
      const ring = styleMesh(new THREE.Mesh(outline(), new THREE.MeshBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0, depthWrite: false })), 'touchCursor', { shape: 'empty', args: [], finish: outline }, {}, { opacity: true });
      ring.position.z = 0.0086; ring.raycast = () => {}; ring.userData.keepLook = true; ring.userData.outsideBody = true;
      const name = new Label(item.label, { size: 0.0098, weight: 700 }); name.position.set(0, -0.052, 0.0088);
      const caption = new Label(item.caption, { size: 0.0072, weight: 500, tone: 'muted' }); caption.position.set(0, -0.067, 0.0088);
      const badge = styleMesh(new THREE.Mesh(roundedDisc(0.0085, 0.004), material(COLORS.accent, { roughness: 0.4 })), 'touchCursor', { shape: 'roundedDisc', args: [0.0085, 0.004] });
      const tick = new Label('✓', { size: 0.011, weight: 700, color: '#ffffff' }); tick.position.z = 0.0045;
      const check = new THREE.Group(); check.add(badge, tick); check.position.set(W / 2 - 0.016, H / 2 - 0.016, 0.009);
      item.model.position.set(0, 0.025, 0.045);
      item.model.userData.outsideBody = true;
      const cursor = touchCursor();
      group.add(slab, ring, name, caption, item.model, check);
      this.add(group, cursor);
      const poke = this.target(new PokeTarget(this, { inside: (px, py) => Math.abs(px - x) < W / 2 && Math.abs(py) < H / 2, centre: new THREE.Vector2(x, 0), top: 0.008, travel: 0.005 }));
      this.listen(poke, e => { if (e.type === 'start') this.select(i, sourceOf(e.source)); });
      poke.step = d => { const next = Math.min(items.length - 1, Math.max(0, (this.index < 0 ? (d > 0 ? -1 : items.length) : this.index) + d)); if (next !== this.index) this.select(next, 'controller'); };
      return { group, ring, check, badge, model: item.model, poke, cursor, hover: 0, picked: i === index ? 1 : 0, spin: 0 };
    });
    this.showStatus();
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
    this.refreshTheme();
  }

  /** The ring and the check carry the theme's selected colour, as a picked key does. */
  protected override refreshTheme(): void {
    const colors = this.theme.colors as { selected?: string; accent: string }, picked = colors.selected ?? colors.accent;
    for (const tile of this.tiles ?? []) {
      tile.ring.material.color.set(picked);
      ((tile.badge.material as THREE.MeshStandardMaterial).color ?? new THREE.Color()).set(picked);
    }
    this.fade(0);
  }

  select(i: number, source: InputSource | 'code' | 'voice' = 'code'): void {
    if (source !== 'code' && source !== 'voice' && !this.enabled) return;
    if (!Number.isInteger(i) || i < 0 || i >= this.items.length || i === this.index) return;
    this.index = i;
    if (source !== 'code' && source !== 'voice') play('press');
    this.showStatus();
    this.emit('change', { index: i, value: this.items[i].value, source });
  }

  /** The ring hugs the cards exactly, not their bevels, selection rings or badges. */
  protected override bodyBounds(): BodyBounds | null {
    return { minX: -this.width / 2, maxX: this.width / 2, minY: -H / 2, maxY: H / 2, maxZ: 0.012 };
  }

  private showStatus(): void { this.status.set(this.index < 0 ? 'Nothing picked' : this.titleLayout === 'above' ? this.items[this.index].label : `Selected: ${this.items[this.index].label}`); }
  protected override titleLayoutChanged(): void { this.showStatus(); }

  update(dt: number): void {
    this.tiles.forEach((tile, i) => {
      const s = tile.poke.state;
      tile.hover = approach(tile.hover, this.enabled && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
      tile.picked = approach(tile.picked, i === this.index ? 1 : 0, dt);
      const lit = Math.max(tile.hover, tile.picked);
      tile.group.position.z = 0.006 * lit - (this.enabled && s.held ? 0.003 : 0);
      tile.ring.material.opacity = Math.max(tile.picked * 0.95, tile.hover * 0.3);
      // Slowly turning; a little faster and larger when pointed at or picked.
      tile.spin += dt * (0.25 + 1.1 * lit);
      tile.model.rotation.y = Math.sin(tile.spin) * 0.6 + tile.spin * 0.15;
      tile.model.scale.setScalar(1 + 0.08 * lit);
      tile.check.visible = tile.picked > 0.05; tile.check.scale.setScalar(Math.max(0.001, tile.picked));
      placeCursor(tile.cursor, tile.poke, 0.009, this.enabled);
    });
    this.fade(dt);
  }
}
