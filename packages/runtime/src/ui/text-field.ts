// Text field: a recessed well with its title above-left and a hint line under it. A poke or click focuses it; while
// focused, on a desktop it takes the computer's keyboard (Tab or Enter next field, Shift+Enter a new line, Esc leaves,
// Backspace deletes). Spoken words arrive through the same setters (Voice Assistant's adapter); words still being
// heard show grey until they are final.
import * as THREE from 'three';
import { PokeTarget } from '../index.ts';
import { Control, sourceOf, type InputSource } from './control.ts';
import { boxVisual } from './default-visuals.ts';
import { Label, wrapText } from './label.ts';
import { play } from './sound.ts';
import { COLORS, approach, material } from './theme.ts';
import { styleMesh, type GeometryInput, type ThemeOptions } from './visual-theme.ts';

export interface TextFieldOptions extends ThemeOptions {
  title: string;
  /** Width of the well in metres. */
  width?: number;
  /** One line (default) or this many. */
  lines?: number;
  placeholder?: string;
  /** Shows "Required" under an empty field. */
  required?: boolean;
}

const SIZE = 0.0092, LINE = 0.0128, PAD = 0.008, SINGLE_H = 0.03, DEFAULT_W = 0.13, CLEAR_R = 0.0062;
const DANGER = '#ff6b6b';
/** Words still being heard: a little dimmer than final text, still light. */
const HEARD = '#c9d3e3';
const BLACK = new THREE.Color('#000000');
/** Where a change to the field came from. */
export type TextSource = InputSource | 'code' | 'voice' | 'keyboard';
export const DICTATING_HINT = 'Dictating · say "Done" to finish';

/** A flat rounded-rectangle outline, centred in x/y. */
function ringGeometry(w: number, h: number, r: number, thickness: number): THREE.ShapeGeometry {
  const path = (x: number, y: number, ww: number, hh: number, rad: number, p: THREE.Path) => {
    const k = Math.min(rad, ww / 2, hh / 2);
    p.moveTo(x + k, y); p.lineTo(x + ww - k, y); p.absarc(x + ww - k, y + k, k, -Math.PI / 2, 0, false);
    p.lineTo(x + ww, y + hh - k); p.absarc(x + ww - k, y + hh - k, k, 0, Math.PI / 2, false);
    p.lineTo(x + k, y + hh); p.absarc(x + k, y + hh - k, k, Math.PI / 2, Math.PI, false);
    p.lineTo(x, y + k); p.absarc(x + k, y + k, k, Math.PI, Math.PI * 1.5, false);
  };
  const outer = new THREE.Shape(); path(-w / 2, -h / 2, w, h, r, outer);
  const hole = new THREE.Path(); path(-w / 2 + thickness, -h / 2 + thickness, w - 2 * thickness, h - 2 * thickness, Math.max(0.0005, r - thickness), hole);
  outer.holes.push(hole);
  return new THREE.ShapeGeometry(outer, 24);
}

const measureContext = typeof document === 'undefined' ? null : document.createElement('canvas').getContext('2d');
function textWidth(text: string, size: number, family: string): number {
  if (!measureContext) return text.length * size * 0.5;
  measureContext.font = `400 64px ${family}`;
  return measureContext.measureText(text).width * (size / 64);
}

const live = new Set<TextField>();
let focusedField: TextField | null = null;

/** The field that has the focus now, if any (the on-screen keyboard types into it). */
export function focusedTextField(): TextField | null { return focusedField; }

export class TextField extends Control {
  value = '';
  /** Words still being heard: shown after the value, grey, until final. */
  partial = '';
  focused = false;
  dictating = false;
  error = '';
  /** A mark that something else (voice) just changed it: the focus ring is drawn at full strength. */
  highlighted = false;
  readonly width: number;
  readonly height: number;
  readonly lines: number;
  readonly label: string;
  readonly required: boolean;
  private readonly placeholder: string;
  private readonly heading: Label;
  private readonly hint: Label;
  private readonly body: Label;
  private readonly well: THREE.Mesh;
  private readonly caret: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly ring: THREE.Mesh<THREE.ShapeGeometry, THREE.MeshBasicMaterial>;
  private readonly clearButton: THREE.Group;
  private readonly poke: PokeTarget;
  private readonly clearPoke: PokeTarget;
  private hover = 0;
  private glow = 0;
  private blink = 0;
  private keys: ((event: KeyboardEvent) => void) | null = null;

  constructor(options: TextFieldOptions) {
    super(options.title, 0);
    this.title.visible = this.status.visible = false;
    this.label = options.title;
    this.width = options.width ?? DEFAULT_W;
    this.lines = Math.max(1, Math.floor(options.lines ?? 1));
    this.placeholder = options.placeholder ?? '';
    this.required = !!options.required;
    this.height = this.lines === 1 ? SINGLE_H : PAD * 2 + LINE * this.lines;
    const w = this.width, h = this.height;
    this.well = boxVisual('fieldWell', w, h, 0.004, 0.007, material(COLORS.well, { roughness: 0.9, metalness: 0 }));
    // Flat marks like the touch cursor: every theme draws them as authored, and they stay part of the theme's own geometry swap.
    const mark = (geometry: THREE.BufferGeometry, input: GeometryInput) => styleMesh(new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0, depthWrite: false })), 'touchCursor', input, {}, { opacity: true });
    const outline = () => ringGeometry(w + 0.003, h + 0.003, 0.0085, 0.0014);
    this.ring = mark(outline(), { shape: 'empty', args: [], finish: outline }) as typeof this.ring;
    this.ring.position.z = 0.0046;
    this.caret = mark(new THREE.PlaneGeometry(0.0009, 0.0125), { shape: 'plane', args: [0.0009, 0.0125] }) as typeof this.caret;
    for (const lit of [this.ring, this.caret]) { lit.raycast = () => {}; lit.userData.keepLook = true; }
    this.heading = new Label(options.title, { size: 0.0082, weight: 700, align: 'left' });
    this.heading.position.set(-w / 2 + 0.001, h / 2 + 0.0085, 0.001);
    this.hint = new Label('', { size: 0.0066, weight: 500, align: 'left', tone: 'muted' });
    this.hint.position.set(-w / 2 + 0.001, -h / 2 - 0.0078, 0.001);
    this.body = new Label('', { size: SIZE, weight: 400, align: 'left', lineHeight: LINE / SIZE });
    this.clearButton = new THREE.Group();
    const cap = boxVisual('segmentCap', CLEAR_R * 2, CLEAR_R * 2, 0.003, CLEAR_R, material(COLORS.capDark, { roughness: 0.5 }));
    const cross = new Label('×', { size: 0.0105, weight: 600 }); cross.position.z = 0.0033;
    this.clearButton.add(cap, cross);
    this.clearButton.position.set(w / 2 - 0.0105, this.lines === 1 ? 0 : h / 2 - 0.0105, 0.004);
    this.clearButton.visible = false;
    this.add(this.well, this.ring, this.heading, this.hint, this.body, this.caret, this.clearButton);
    const overClear = (x: number, y: number) => this.clearButton.visible && Math.hypot(x - this.clearButton.position.x, y - this.clearButton.position.y) < 0.009;
    this.poke = this.target(new PokeTarget(this, { inside: (x, y) => Math.abs(x) < w / 2 && Math.abs(y) < h / 2 && !overClear(x, y), top: 0.004, travel: 0.003 }));
    this.listen(this.poke, e => { if (e.type === 'start') { play('press'); this.focus(sourceOf(e.source)); } });
    this.clearPoke = this.target(new PokeTarget(this, { inside: overClear, centre: new THREE.Vector2(this.clearButton.position.x, this.clearButton.position.y), top: 0.007, travel: 0.003 }));
    this.listen(this.clearPoke, e => { if (e.type === 'start' && this.clearButton.visible) { play('press'); this.clearText(sourceOf(e.source)); } });
    live.add(this);
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
    this.redraw();
  }

  /** Puts the text in without raising `change`: the app's own value, or what voice wrote. */
  setValue(text: string): void { this.value = text; if (text) this.error = ''; this.redraw(); }
  setPartial(text: string): void { this.partial = text; this.redraw(); }
  setDictating(on: boolean): void { this.dictating = on; if (!on) this.partial = ''; this.redraw(); }
  setError(text: string): void { this.error = text; this.redraw(); }
  setHighlighted(on: boolean): void { this.highlighted = on; }

  /** Takes the focus (the one field that has it), and on a desktop the computer's keyboard. */
  focus(source: TextSource = 'code'): void {
    if (this.focused || !this.enabled) return;
    focusedField?.blur('code');
    focusedField = this;
    this.focused = true;
    this.blink = 0;
    this.listenToKeys();
    this.redraw();
    this.emit('open', { source });
  }

  /** Leaves the field. */
  blur(source: TextSource = 'code'): void {
    if (!this.focused) return;
    this.focused = false;
    if (focusedField === this) focusedField = null;
    this.dictating = false; this.partial = '';
    this.stopKeys();
    this.redraw();
    this.emit('close', { source });
  }

  /** Types at the end: what a keyboard key or the on-screen keyboard does. */
  insert(text: string, source: TextSource = 'keyboard'): void {
    if (!text) return;
    this.setValue(this.value + text);
    this.emit('change', { value: this.value, source });
  }
  backspace(source: TextSource = 'keyboard'): void {
    if (!this.value) return;
    this.setValue(this.value.slice(0, -1));
    this.emit('change', { value: this.value, source });
  }
  clearText(source: InputSource | 'keyboard' | 'code' | 'voice' = 'code'): void {
    if (!this.value) return;
    this.setValue('');
    this.emit('change', { value: '', source });
  }

  /** The next field in the order they were made that is on screen and enabled; the last one ends the form. */
  next(): void {
    const shown = [...live].filter(field => field.enabled && field.visibleInScene());
    const at = shown.indexOf(this), following = shown[at + 1];
    this.blur('keyboard');
    if (following) following.focus('keyboard');
    this.emit('action', { type: following ? 'next' : 'end', source: 'keyboard' });
  }

  private visibleInScene(): boolean {
    for (let o: THREE.Object3D | null = this; o; o = o.parent) if (!o.visible) return false;
    return true;
  }

  private listenToKeys(): void {
    if (this.keys || typeof globalThis.addEventListener !== 'function') return;
    this.keys = (event: KeyboardEvent) => {
      const target = event.target as { tagName?: string; isContentEditable?: boolean } | null;
      if (target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName ?? '') || target.isContentEditable)) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === 'Tab') { event.preventDefault(); this.next(); }
      else if (event.key === 'Enter') { event.preventDefault(); if (event.shiftKey && this.lines > 1) this.insert('\n'); else this.next(); }
      else if (event.key === 'Escape') { event.preventDefault(); this.blur('keyboard'); }
      else if (event.key === 'Backspace') { event.preventDefault(); this.backspace(); }
      else if (event.key.length === 1) { event.preventDefault(); this.insert(event.key); }
    };
    globalThis.addEventListener('keydown', this.keys, true);
  }
  private stopKeys(): void {
    if (this.keys) globalThis.removeEventListener?.('keydown', this.keys, true);
    this.keys = null;
  }

  private redraw(): void {
    const w = this.width, h = this.height, family = this.theme.typography.family;
    const innerW = w - PAD * 2 - (this.value && this.focused ? 0.014 : 0);
    const heard = this.dictating && this.partial ? (this.value ? `${this.value} ${this.partial}` : this.partial) : this.value;
    const empty = !heard;
    const text = empty ? this.placeholder : heard;
    let lines: string[];
    if (this.lines === 1) {
      // One line keeps the end of what was typed in view.
      let t = text;
      while (t.length > 1 && textWidth(t, SIZE, family) > innerW) t = t.slice(1);
      lines = [t !== text ? `…${t.slice(1)}` : t];
    } else {
      lines = wrapText(text, innerW, SIZE, family, 400);
      if (lines.length > this.lines) lines = lines.slice(-this.lines);
    }
    const pending = this.dictating && !!this.partial;
    this.body.set(lines.join('\n'), empty ? this.theme.colors.muted : pending ? HEARD : this.theme.colors.text);
    const top = this.lines === 1 ? 0 : h / 2 - PAD - LINE / 2;
    this.body.position.set(-w / 2 + PAD - 0.0006, this.lines === 1 ? 0 : top - (LINE * (lines.length - 1)) / 2, 0.0042);
    const last = lines[lines.length - 1] ?? '';
    this.caret.position.set(-w / 2 + PAD + (empty ? 0 : textWidth(last, SIZE, family)) + 0.0006, this.lines === 1 ? 0 : top - LINE * (lines.length - 1), 0.0044);
    this.clearButton.visible = !!this.value && this.focused && !this.dictating;
    const message = this.error || (this.dictating ? DICTATING_HINT : this.focused ? 'Type or speak' : this.required && !this.value ? 'Required' : '');
    this.hint.set(message, this.error ? DANGER : this.dictating ? this.theme.colors.accent : this.theme.colors.muted);
  }

  protected override refreshTheme(): void {
    this.ring.material.color.set(this.error && !this.focused ? DANGER : this.theme.colors.accent);
    this.caret.material.color.set(this.theme.colors.accent);
    this.redraw();
    this.fade(0);
  }

  private readonly blackWell = new THREE.MeshBasicMaterial({ color: BLACK });
  private litWell?: THREE.Material | THREE.Material[];

  update(dt: number): void {
    const s = this.poke.state;
    this.hover = approach(this.hover, this.enabled && (s.hovering || s.mouseOver || s.rayOver) ? 1 : 0, dt);
    this.glow = approach(this.glow, this.focused || this.highlighted ? 1 : 0, dt);
    this.ring.material.color.set(this.error && !this.focused ? DANGER : this.theme.colors.accent);
    // Accent: a focused well is black.
    if (this.themeId === 'accent') {
      const mesh = this.well as THREE.Mesh;
      const black = this.glow > 0.5;
      if (black && mesh.material !== this.blackWell) { this.litWell = mesh.material; mesh.material = this.blackWell; }
      else if (!black && mesh.material === this.blackWell && this.litWell) mesh.material = this.litWell;
    }
    this.ring.material.opacity = Math.max(this.themeId === 'accent' ? 0 : this.glow * 0.95, this.error ? 0.8 : 0, this.hover * 0.25);
    this.blink += dt;
    this.caret.material.opacity = this.focused ? (this.dictating ? 0.55 + 0.45 * Math.sin(this.blink * 6) : (Math.floor(this.blink * 1.9) % 2 ? 0 : 1)) : 0;
    this.fade(dt);
  }

  protected override cancel(): void { this.blur('code'); }

  override dispose(): void {
    live.delete(this);
    this.blur('code');
    super.dispose();
  }
}
