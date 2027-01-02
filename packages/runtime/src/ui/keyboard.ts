// Keyboard: typing without a physical keyboard. It shows tilted, like a tray, while a text field has the focus in a
// headset session, and is never drawn on a desktop. A hand poke or a controller ray presses a key and types into the
// focused field; Done leaves the field. Built from the kit's own tray, key and label parts, so every theme draws it.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { Label } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, material } from './theme.ts';
import { focusedTextField, keepTextFocus } from './text-field.ts';
import type { ThemeOptions } from './visual-theme.ts';

export interface KeyboardOptions extends ThemeOptions {
  /** Whether a headset session is running. The keyboard shows only then; omitted, it never shows. */
  presenting?: () => boolean;
  /** `field` shows it whenever a field has the focus, headset or not (for a showcase); the default shows it in a headset only. */
  showWhen?: 'headset' | 'field';
  /** Tilt toward the person, in radians about x. */
  tilt?: number;
}

const KEY = 0.0205, GAP = 0.0032, UNIT = KEY + GAP;
const LETTERS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const SYMBOLS = ['1234567890', '-/:;()$&@', '?!\'"%#+'];
/** Key widths in key units; every other key is one. */
const WIDE: Record<string, number> = { space: 4.6, done: 2.2, shift: 1.5, back: 1.5, layer: 1.5 };
/** Character keys are `<row><column>`; the rest are named. */
const ROWS: string[][] = [
  [...'0123456789'].map((_, i) => `0${i}`),
  [...'012345678'].map((_, i) => `1${i}`),
  ['shift', ...[...'0123456'].map((_, i) => `2${i}`), 'back'],
  ['layer', 'comma', 'space', 'period', 'done'],
];
const widthOf = (id: string) => (WIDE[id] ?? 1) * UNIT - GAP;
const isChar = (id: string) => /^\d\d$/.test(id);
const SPECIAL_LABEL: Record<string, string> = { space: 'space', back: '⌫', shift: '⇧', done: 'Done', comma: ',', period: '.' };
const LIGHTEN = new THREE.Color('#ffffff');
const SPECIAL_CAP = '#323a47';

interface Key { id: string; cap: THREE.Group; mat: THREE.MeshStandardMaterial; label: Label; poke: PokeTarget; hover: number }

export class Keyboard extends Control {
  shift = false;
  /** The digits and symbols layer (the 123 key). */
  symbols = false;
  readonly width: number;
  readonly height: number;
  private readonly keys: Key[] = [];
  private readonly options: KeyboardOptions;
  private level = 0;
  private open = false;
  /** Typing on the keyboard, keys or tray, keeps the field it types into. */
  private readonly unkeep = keepTextFocus(this);

  constructor(options: KeyboardOptions = {}) {
    super('Keyboard', 0);
    this.options = options;
    this.title.visible = this.status.visible = false;
    const rowW = ROWS.map(row => row.reduce((a, id) => a + widthOf(id) + GAP, -GAP));
    this.width = Math.max(...rowW) + 0.02; this.height = ROWS.length * UNIT + 0.016;
    const tray = boxVisual('board', this.width, this.height, 0.006, 0.012, material('#1c222b', { roughness: 0.72, metalness: 0.03 }));
    tray.position.z = -0.003;
    this.add(tray);
    ROWS.forEach((row, r) => {
      let x = -rowW[r] / 2;
      const y = this.height / 2 - 0.008 - UNIT / 2 - r * UNIT;
      for (const id of row) {
        const w = widthOf(id), cx = x + w / 2; x += w + GAP;
        const mat = material(id === 'done' ? COLORS.accent : isChar(id) ? COLORS.capDark : SPECIAL_CAP, { roughness: 0.45 });
        const cap = new THREE.Group();
        cap.add(boxVisual('buttonPill', w, KEY, 0.006, 0.0045, mat));
        const label = new Label('', { size: isChar(id) ? 0.0088 : 0.0072, weight: isChar(id) ? 500 : 600, color: '#ffffff' });
        label.position.z = 0.0064;
        cap.add(label); cap.position.set(cx, y, 0);
        this.add(cap);
        const poke = this.target(new PokeTarget(this, {
          inside: (px, py) => this.open && this.keyVisible(id) && Math.abs(px - cx) < w / 2 + GAP / 2 && Math.abs(py - y) < KEY / 2 + GAP / 2,
          centre: new THREE.Vector2(cx, y), top: 0.006, travel: 0.004,
        }));
        this.listen(poke, e => { if (e.type === 'start' && this.open) this.press(id, sourceOf(e.source)); });
        this.keys.push({ id, cap, mat, label, poke, hover: 0 });
      }
    });
    this.rotation.x = -(options.tilt ?? 0.5);
    this.visible = false;
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
    this.relabel();
  }

  /** What a key makes now: a character, or its name (back, done). */
  keyValue(id: string): string {
    if (id === 'comma') return ',';
    if (id === 'period') return '.';
    if (id === 'space') return ' ';
    if (!isChar(id)) return id;
    const char = (this.symbols ? SYMBOLS : LETTERS)[Number(id[0])][Number(id[1])];
    return this.shift && !this.symbols ? char.toUpperCase() : char;
  }
  private keyVisible(id: string): boolean { return !(id === 'shift' && this.symbols); }
  private relabel(): void {
    for (const k of this.keys) {
      k.cap.visible = this.keyVisible(k.id);
      k.label.set(k.id === 'layer' ? (this.symbols ? 'abc' : '123') : SPECIAL_LABEL[k.id] ?? this.keyValue(k.id));
    }
  }

  /** Presses a key as a poke or a ray does: types into the focused field, or leaves it (Done). */
  press(id: string, source: InputSource = 'hand'): void {
    play('press');
    if (id === 'shift') { this.shift = !this.shift; this.relabel(); return; }
    if (id === 'layer') { this.symbols = !this.symbols; this.shift = false; this.relabel(); return; }
    const field = focusedTextField(), key = this.keyValue(id);
    if (field) {
      if (id === 'done') field.blur(source);
      else if (id === 'back') field.backspace(source);
      else field.insert(key, source);
    }
    this.emit('key', { key: id === 'done' || id === 'back' ? id : key, source });
    if (this.shift && isChar(id)) { this.shift = false; this.relabel(); }
  }

  /** Whether it is showing: a field has the focus, in a headset (or anywhere, with showWhen 'field'). */
  get shown(): boolean { return this.open; }

  update(dt: number): void {
    this.open = !!focusedTextField() && (this.options.showWhen === 'field' || !!this.options.presenting?.());
    this.level = approach(this.level, this.open ? 1 : 0, dt);
    this.visible = this.level > 0.02;
    this.scale.setScalar(0.92 + 0.08 * this.level);
    for (const k of this.keys) {
      const s = k.poke.state;
      k.hover = approach(k.hover, this.open && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
      k.cap.position.z = -0.003 * (s.held ? 1 : 0) + 0.0015 * k.hover;
      const lit = k.id === 'done' || (k.id === 'shift' && this.shift);
      k.mat.color.set(lit ? COLORS.accent : isChar(k.id) ? COLORS.capDark : SPECIAL_CAP).lerp(LIGHTEN, k.hover * 0.18);
    }
    this.fade(dt);
  }

  override dispose(): void {
    this.unkeep();
    super.dispose();
  }
}
