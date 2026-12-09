// Dial (rotary knob), 270 degrees of travel, clockwise = up, a detent tick every 1/20 and stops at the ends. Three ways to turn it:
//  - touch: press the knob with a fingertip (a touch ring shows the contact) and move the finger around it in an arc;
//    the finger stays on the knob, even slightly lifted, until it clearly lifts;
//  - pinch: pinch the knob and twist the hand like a screwdriver; 45 degrees of roll covers the whole range; the hold
//    lasts wherever the hand goes until the fingers open for 0.15 s (a brief tracking drop does not let go);
//  - mouse: a straight drag, up or right turns it up, down or left turns it down.
import * as THREE from 'three';
import { KP } from '../hands.ts';
import { isHandId, isRaySource, PinchTarget, PokeTarget, type TargetEvent } from '../index.ts';
import type { SceneHand } from '../scene-hands.ts';
import { Control, PINCH_RADIUS, PINCH_REACH_AHEAD, PINCH_RELEASE_GRACE, placeCursor, touchCursor } from './control.ts';
import { SLIDER_HOLD_LIFT } from './slider.ts';
import { pitchOf, play } from './sound.ts';
import { dialVisual } from './default-visuals.ts';
import { approach } from './theme.ts';
import type { ThemeOptions } from './visual-theme.ts';

// The knob rests on the base plane (z = 0), as every control does; its face stays 17 mm out.
const R = 0.022, KNOB_D = 0.017, KNOB_Z = 0;
const SWEEP = THREE.MathUtils.degToRad(270);
const START = THREE.MathUtils.degToRad(225);  // angle of value 0 (lower left); value 1 at -45 deg
const DETENTS = 20;
const TICKS = 28;
const MOUSE_RANGE = 0.1;  // metres of straight mouse drag for the whole 0..1 range
const TOUCH_TRAVEL = 0.005;
/** Pinch twist: this much hand roll covers the whole 0..1 range (a wrist turns only so far, so it is geared up). */
export const SCREW_RANGE = THREE.MathUtils.degToRad(45);

export class Dial extends Control {
  value = 0;
  private readonly knob: THREE.Group;
  private readonly knobMaterial: THREE.MeshStandardMaterial;
  private readonly ticks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
  private readonly pinch: PinchTarget;
  private readonly touch: PokeTarget;
  private readonly cursor = touchCursor();
  /** touch: fingertip angle around the centre; pinch: the hand's roll about the knob axis */
  private angle: number | null = null;
  /** mouse drag: last pointer position (local metres) */
  private mouseAt: THREE.Vector2 | null = null;
  private shown = 0;
  private hover = 0;
  private press = 0;

  constructor(title: string, options: ThemeOptions = {}) {
    super(title, -R - 0.024);
    const visual = dialVisual(R, KNOB_D, KNOB_Z, TICKS, START, SWEEP);
    this.knob = visual.knob;
    this.knobMaterial = visual.knobMaterial;
    this.ticks = visual.ticks;
    this.add(...visual.root.children.slice());
    // A pinch takes it from a little in front of the knob, before the fingers reach it: within 8 cm of a point
    // 2 cm out from the knob face (nearest target still wins between neighbours).
    this.pinch = this.target(new PinchTarget(this, { position: new THREE.Vector3(0, 0, KNOB_Z + KNOB_D + PINCH_REACH_AHEAD), radius: PINCH_RADIUS }));
    this.touch = this.target(new PokeTarget(this, { inside: (x, y) => Math.hypot(x, y) < R, top: KNOB_Z + KNOB_D, travel: TOUCH_TRAVEL }));
    this.touch.tuning = { holdLift: SLIDER_HOLD_LIFT };
    this.pinch.tuning = { pinchReleaseGrace: PINCH_RELEASE_GRACE };
    this.listen(this.pinch, (e) => (isRaySource(e.source) ? this.onMouse(e) : this.onScrew(e)));
    this.listen(this.touch, (e) => (isRaySource(e.source) ? this.onMouse(e) : this.onArc(e)));
    // A controller's step action turns the knob by one detent.
    this.pinch.step = this.touch.step = (d) => this.setValue(Math.round(this.value * DETENTS + d) / DETENTS, 'controller');
    this.showStatus();
    this.add(this.cursor);
    this.visuals.capture(this);
    if (options.theme) this.setTheme(options.theme);
  }

  /** Mouse or controller ray: a straight drag, the larger of the horizontal and vertical movement, 10 cm for the full range. */
  private onMouse(e: TargetEvent): void {
    const mode = e.source === 'controller' ? 'controller' : 'mouse';
    if (e.type === 'start') { this.mouseAt = new THREE.Vector2(e.local.x, e.local.y); play('grab'); this.emit('grab', { mode }); }
    else if (e.type === 'move' && this.mouseAt) {
      const dx = e.local.x - this.mouseAt.x, dy = e.local.y - this.mouseAt.y;
      this.mouseAt.set(e.local.x, e.local.y);
      this.setValue(this.value + (Math.abs(dx) > Math.abs(dy) ? dx : dy) / MOUSE_RANGE, mode);
    } else if (e.type === 'end') { this.mouseAt = null; this.emit('release', { mode }); }
  }

  /** Touch: the fingertip's arc around the centre turns the knob (near the centre the angle is noise and is skipped). */
  private onArc(e: TargetEvent): void {
    const a = Math.hypot(e.local.x, e.local.y) > R * 0.3 ? Math.atan2(e.local.y, e.local.x) : null;
    if (e.type === 'start') { this.angle = a; play('grab'); this.emit('grab', { mode: 'touch' }); }
    else if (e.type === 'move') {
      if (a !== null && this.angle !== null) this.turn(a - this.angle, 'touch');
      this.angle = a;
    } else if (e.type === 'end') { this.angle = null; this.emit('release', { mode: 'touch' }); }
  }

  /** Pinch: a screwdriver twist; the hand's roll about the knob axis turns it, wherever the pinch moves. */
  private onScrew(e: TargetEvent): void {
    const a = e.hand ? this.rollOf(e.hand) : null;
    if (e.type === 'start') { this.angle = a; play('grab'); this.emit('grab', { mode: 'pinch' }); }
    else if (e.type === 'move') {
      if (a !== null && this.angle !== null) {
        // Unwrap first, then gear up: a geared turn may exceed half a revolution and must not wrap backwards.
        const roll = Math.atan2(Math.sin(a - this.angle), Math.cos(a - this.angle));
        this.setValue(this.value - roll / SCREW_RANGE, 'pinch');
      }
      this.angle = a;
    } else if (e.type === 'end') { this.angle = null; this.emit('release', { mode: 'pinch' }); }
  }

  /**
   * The hand's roll about the knob axis: the angle of its knuckle line (index to pinky knuckle) in the knob's plane.
   * Null while the knuckle line points mostly along the axis, where the roll cannot be read.
   */
  private rollOf(h: SceneHand): number | null {
    const index = h.points[KP.INDEX_MCP], pinky = h.points[KP.PINKY_MCP];
    if (!index || !pinky) return null;
    const a = this.worldToLocal(index.clone()), b = this.worldToLocal(pinky.clone());
    const dx = b.x - a.x, dy = b.y - a.y, length = a.distanceTo(b);
    return length > 1e-6 && Math.hypot(dx, dy) > length * 0.5 ? Math.atan2(dy, dx) : null;
  }

  private showStatus(): void {
    this.status.set(`Value: ${Math.round(this.value * 100)}`);
  }

  /** Turns by a change in pointer angle (radians, counter-clockwise positive). */
  private turn(da: number, source: string): void {
    // Unwrap across the -pi/pi seam.
    da = Math.atan2(Math.sin(da), Math.cos(da));
    this.setValue(this.value - da / SWEEP, source);
  }

  private setValue(value: number, source: string): void {
    const v = THREE.MathUtils.clamp(value, 0, 1);
    if (v === this.value) return;
    const before = Math.round(this.value * DETENTS);
    this.value = v;
    const after = Math.round(v * DETENTS);
    if (after !== before) play(v === 0 || v === 1 ? 'step' : 'detent', pitchOf(v));
    this.showStatus();
    this.emit('change', { value: v, source });
  }

  update(dt: number): void {
    const s = this.pinch.state, t = this.touch.state;
    this.shown = approach(this.shown, this.value, dt, 30);
    this.knob.rotation.z = START - Math.PI / 2 - this.shown * SWEEP;
    this.press = approach(this.press, s.held || t.held ? 1 : 0, dt);
    this.hover = approach(this.hover, this.enabled ? Math.max(s.proximity * 0.6, t.proximity * 0.6, s.mouseOver || t.mouseOver || s.rayOver || t.rayOver ? 0.6 : 0) : 0, dt);
    this.knob.position.z = KNOB_Z + this.press * 0.002;
    // The touch ring follows a hovering fingertip; once the knob is taken (touch or pinch) it sits at the knob's centre.
    placeCursor(this.cursor, this.touch, this.knob.position.z + KNOB_D, this.enabled);
    const handHeld = this.enabled && [s, t].some(state => state.held && isHandId(state.holder));
    if (handHeld) {
      this.cursor.visible = true;
      this.cursor.position.set(0, 0, this.knob.position.z + KNOB_D + 0.0004);
      this.cursor.scale.setScalar(1);
      this.cursor.material.opacity = 1;
    }
    this.refreshTheme();
    this.fade(dt);
  }

  protected refreshTheme(): void {
    const colors = this.theme.colors;
    this.knobMaterial.color.set(colors.cap).lerp(new THREE.Color(colors.accent), this.press * 0.55 + this.hover * 0.25);
    this.knobMaterial.emissive.set(colors.accent).multiplyScalar(this.press * 0.25 + this.hover * 0.08);
    const lit = this.value * (TICKS - 1);
    this.ticks.forEach((t, i) => t.material.color.set(i <= lit + 1e-6 ? colors.accent : colors.track));
    this.fade(0);
  }

  protected cancel(): void {
    this.angle = null;
    this.mouseAt = null;
  }
}
