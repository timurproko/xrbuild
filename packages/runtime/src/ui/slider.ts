// Slider and stepped slider. Three ways to hold the handle:
//  - touch-drag: push the fingertip onto the handle and slide; a touch ring shows the contact and the handle stays
//    with the finger, even off the handle or slightly lifted, until the finger clearly lifts (poke target on the handle);
//  - pinch: pinch at the handle (from a little in front of it), move, open the fingers; the hold follows the pinch
//    wherever it goes and survives a brief tracking drop; the touch ring sits on the handle meanwhile;
//  - the track: a poke (or mouse press) on the track jumps the handle there and drags on.
// A stepped slider snaps to its steps with a tick per step, pitched by position (higher toward the end);
// the handle eases onto each step. A smooth slider ticks softly every 5 % of travel (like the dial's
// detents) and clicks at each end.
import * as THREE from 'three';
import { isHandId, isRaySource, PinchTarget, PokeTarget, type TargetEvent } from '../index.ts';
import { Control, PINCH_RADIUS, PINCH_REACH_AHEAD, PINCH_RELEASE_GRACE, placeCursor, sourceOf, touchCursor } from './control.ts';
import { pitchOf, play } from './sound.ts';
import { sliderVisual } from './default-visuals.ts';
import { approach } from './theme.ts';
import { replaceStyledGeometry, type ThemeOptions } from './visual-theme.ts';
import { Label } from './label.ts';

export interface SliderOptions extends ThemeOptions {
  title: string;
  length?: number;
  /** number of positions (>= 2) for a stepped slider; omit for a continuous one */
  steps?: number;
  /** names of a stepped slider's positions, shown above the track and as its status; their count sets `steps` */
  labels?: readonly string[];
  /** where the step names sit: above the track (default), below it above the title, or nowhere (status only) */
  labelSide?: 'top' | 'bottom' | 'none';
  value?: number;
}

const TRACK_H = 0.012, TRACK_D = 0.005;
const FILL_H = TRACK_H * 0.55;
const HANDLE_W = 0.022, HANDLE_H = 0.032, HANDLE_D = 0.014;
const HANDLE_Z = 0.004;
const HANDLE_TOP = HANDLE_Z + HANDLE_D;
const TOUCH_TRAVEL = 0.006;
/** Step names sit this far from the track centre, clear of the handle; below, they stay above the title line. */
const STEP_LABEL_Y = 0.026, STEP_LABEL_Y_BELOW = -0.0225;
/** A touch drag lets go only once the fingertip is this far in front of the surface (an unsteady finger keeps dragging). */
export const SLIDER_HOLD_LIFT = 0.015;

export type SliderMode = 'touch' | 'pinch' | 'mouse' | 'controller' | 'hand-ray';

export class Slider extends Control {
  /** 0..1 (stepped: step / (steps - 1)) */
  value: number;
  readonly steps: number | null;
  /** names of the stepped positions, or null */
  readonly labels: readonly string[] | null;
  readonly length: number;
  private readonly stepLabels: Label[] = [];
  private readonly handle: THREE.Group;
  private readonly handleMaterial: THREE.MeshStandardMaterial;
  private readonly fill: THREE.Mesh;
  /** length the fill geometry was built for (rebuilt, not stretched: stretching flattens its round ends) */
  private fillBuiltW = 0;
  private readonly pinch: PinchTarget;
  private readonly touch: PokeTarget;
  private readonly track: PokeTarget;
  private readonly cursor = touchCursor();
  private grab: { mode: SliderMode; offset: number } | null = null;
  private shownX: number;
  private hover = 0;
  private press = 0;

  constructor(options: SliderOptions) {
    super(options.title, -0.032);
    this.length = options.length ?? 0.15;
    this.labels = options.labels && options.labels.length >= 2 ? [...options.labels] : null;
    this.steps = this.labels ? this.labels.length : options.steps && options.steps >= 2 ? options.steps : null;
    this.value = this.snap(options.value ?? 0);
    const L = this.length;
    const visual = sliderVisual(L, this.steps, TRACK_H, TRACK_D, HANDLE_W, HANDLE_H, HANDLE_D, HANDLE_Z);
    this.handle = visual.handle;
    this.handleMaterial = visual.handleMaterial;
    this.fill = visual.fill;
    this.add(...visual.root.children.slice());
    this.shownX = this.xOf(this.value);
    for (const [i, text] of (options.labelSide === 'none' ? [] : this.labels ?? []).entries()) {
      const label = new Label(text, { size: 0.0062, weight: 600, tone: 'muted' });
      label.position.set(this.xOf(i / (this.steps! - 1)), options.labelSide === 'bottom' ? STEP_LABEL_Y_BELOW : STEP_LABEL_Y, 0.001);
      this.stepLabels.push(label); this.add(label);
    }

    // Targets in the slider's frame; the handle ones follow the value.
    const hx = () => this.xOf(this.value);
    this.pinch = this.target(new PinchTarget(this, { position: new THREE.Vector3(hx(), 0, HANDLE_TOP + PINCH_REACH_AHEAD), radius: PINCH_RADIUS }));
    this.pinch.tuning = { pinchReleaseGrace: PINCH_RELEASE_GRACE };
    this.touch = this.target(new PokeTarget(this, {
      inside: (x, y) => Math.abs(x - hx()) < HANDLE_W / 2 && Math.abs(y) < HANDLE_H / 2,
      centre: new THREE.Vector2(hx(), 0), top: HANDLE_TOP, travel: TOUCH_TRAVEL,
    }));
    this.track = this.target(new PokeTarget(this, {
      inside: (x, y) => Math.abs(x) < L / 2 + TRACK_H / 2 && Math.abs(y) < TRACK_H / 2 && Math.abs(x - hx()) >= HANDLE_W / 2,
      top: TRACK_D, travel: 0.005,
    }));
    this.touch.tuning = { holdLift: SLIDER_HOLD_LIFT };
    this.track.tuning = { holdLift: SLIDER_HOLD_LIFT };
    this.listen(this.pinch, (e) => this.onTarget(e, 'pinch', true));
    this.listen(this.touch, (e) => this.onTarget(e, 'touch', true));
    this.listen(this.track, (e) => this.onTarget(e, 'touch', false));
    // A controller's step action moves one step (a stepped slider) or 1/20 of the range.
    this.pinch.step = this.touch.step = this.track.step = (d) => this.stepBy(d);
    this.showStatus();
    this.add(this.cursor);
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  private onTarget(e: TargetEvent, handMode: SliderMode, fromHandle: boolean): void {
    const mode: SliderMode = isRaySource(e.source) ? e.source : handMode;
    // A stepped slider's track is a row of choices: a tap moves the thumb to that step without taking hold of it.
    // Only the thumb itself is grabbed and dragged.
    if (this.steps && !fromHandle) {
      if (e.type === 'start' && !this.grab) this.moveTo(e.local.x, mode);
      return;
    }
    if (e.type === 'start') {
      if (this.grab) return;  // one holder at a time (the core keeps targets exclusive per hand, not across targets)
      // On the handle: drag it from where it was taken; on the track: jump there first.
      const offset = fromHandle ? this.xOf(this.value) - e.local.x : 0;
      this.begin(mode, offset);
      if (!fromHandle) this.moveTo(e.local.x, mode);
    } else if (e.type === 'move') {
      if (this.grab) this.moveTo(e.local.x + this.grab.offset, mode);
    } else if (e.type === 'end') {
      this.release();
    }
  }

  private stepBy(d: 1 | -1): void {
    if (this.grab) return;
    const unit = this.steps ? 1 / (this.steps - 1) : 1 / 20;
    this.moveTo(this.xOf(this.snap(Math.round(this.value / unit + d) * unit)), 'controller');
  }

  private xOf(v: number): number { return -this.length / 2 + v * this.length; }

  private snap(v: number): number {
    v = THREE.MathUtils.clamp(v, 0, 1);
    return this.steps ? Math.round(v * (this.steps - 1)) / (this.steps - 1) : v;
  }

  get step(): number {
    return this.steps ? Math.round(this.value * (this.steps - 1)) : 0;
  }

  /** Writes the status line: the step's name, or the position ("5 of 10" above the control, "Step: 5 / 10" under it). */
  showStatus(): void {
    const above = this.titleLayout === 'above';
    this.status.set(this.labels ? this.labels[this.step] : this.steps ? (above ? `${this.step + 1} of ${this.steps}` : `Step: ${this.step + 1} / ${this.steps}`) : (above ? this.value.toFixed(2) : `Value: ${this.value.toFixed(2)}`));
  }

  protected override titleLayoutChanged(): void { this.showStatus(); }

  /** Moves to the value under local x; emits change (and a tick per step). */
  private moveTo(x: number, source: SliderMode): void {
    const v = this.snap((x + this.length / 2) / this.length);
    if (v === this.value) return;
    const before = this.step;
    const old = this.value;
    this.value = v;
    // Stepped: a tick per step, higher toward the top. Smooth: a soft detent every 5 %, the ends click.
    if (this.steps && this.step !== before) play('step', pitchOf(v));
    if (!this.steps) {
      if (v === 0 || v === 1) play('step', pitchOf(v));
      else if (Math.floor(v * 20) !== Math.floor(old * 20)) play('detent', pitchOf(v));
    }
    this.showStatus();
    this.emit('change', { value: v, step: this.step, source });
  }

  update(dt: number): void {
    // The handle targets follow the value.
    const hx = this.xOf(this.value);
    this.pinch.position.x = hx;
    this.touch.centre.x = hx;
    // A stepped track is its own set of choices: a finger over it lights the step dot, not the thumb.
    const trackHover = this.steps ? 0 : this.track.state.proximity * 0.5;
    const hoverFrom = Math.max(this.touch.state.proximity, this.pinch.state.proximity * 0.5, trackHover, (this.steps ? [this.touch, this.pinch].some(t => t.state.mouseOver || t.state.rayOver) : this.pointedAt) ? 0.6 : 0);
    // Visuals: the handle eases onto its (snapped) position, lifts while held.
    this.shownX = approach(this.shownX, hx, dt, this.steps ? 16 : 40);
    this.press = approach(this.press, this.grab ? 1 : 0, dt);
    this.hover = approach(this.hover, this.enabled ? hoverFrom : 0, dt);
    this.handle.position.set(this.shownX, 0, HANDLE_Z + this.press * 0.003 - (this.grab?.mode === 'touch' ? Math.min(this.touch.state.depth, TOUCH_TRAVEL) * 0.5 : 0));
    // The touch ring: under a hovering fingertip, then on the handle for the whole touch drag.
    const heldPoke = [this.touch, this.track].find(t => t.state.held && isHandId(t.state.holder));
    const poke = heldPoke ?? (this.track.state.proximity > this.touch.state.proximity ? this.track : this.touch);
    placeCursor(this.cursor, poke, poke === this.track ? TRACK_D : HANDLE_TOP, this.enabled);
    // A stepped slider's track: the ring sits on the centre of the step dot the finger is over, like the switch's knob.
    if (this.steps && poke === this.track && this.cursor.visible) {
      this.cursor.position.x = this.xOf(this.snap((this.cursor.position.x + this.length / 2) / this.length));
      this.cursor.position.y = 0;
    }
    const pinched = this.pinch.state.held && isHandId(this.pinch.state.holder);
    // A tap on a stepped track is a choice, not a hold: the thumb arriving at the step is the feedback, without a ring.
    if (this.steps && heldPoke === this.track && !pinched) this.cursor.visible = false;
    else if (this.enabled && (heldPoke || pinched)) {
      this.cursor.visible = true;
      this.cursor.position.set(this.shownX, 0, this.handle.position.z + HANDLE_D + 0.0016);
      this.cursor.scale.setScalar(1);
      this.cursor.material.opacity = 1;
    }
    this.refreshTheme();
    if (!this.steps) {
      // Fully round ends, from the track's left end to under the handle; rebuilt every 0.5 mm of change.
      const fh = FILL_H, left = -this.length / 2 - fh / 2;
      const w = Math.max(fh, this.shownX + fh / 2 - left);
      if (Math.abs(w - this.fillBuiltW) > 0.0005) {
        replaceStyledGeometry(this.fill, { shape: 'box', args: [w, fh, TRACK_D + 0.0006, fh / 2] }, this.theme);
        this.fillBuiltW = w;
      }
      this.fill.position.x = left + this.fillBuiltW / 2;
    }
    this.fade(dt);
  }

  protected refreshTheme(): void {
    const colors = this.theme.colors;
    // The chosen step's name reads in the accent; the others stay muted.
    for (const [i, label] of this.stepLabels.entries()) label.set(this.labels![i], i === this.step ? colors.accent : colors.muted);
    this.handleMaterial.color.set(colors.cap).lerp(new THREE.Color(colors.accent), this.press * 0.5 + this.hover * 0.2);
    this.handleMaterial.emissive.set(colors.accent).multiplyScalar(this.press * 0.2 + this.hover * 0.08);
    this.fade(0);
  }

  private begin(mode: SliderMode, offset: number): void {
    this.grab = { mode, offset };
    play('grab');
    this.emit('grab', { mode });
  }

  private release(): void {
    if (!this.grab) return;
    const mode = this.grab.mode;
    this.grab = null;
    play('release', 0.8);
    this.emit('release', { mode });
  }

  protected cancel(): void {
    this.release();
  }
}

export { sourceOf };
