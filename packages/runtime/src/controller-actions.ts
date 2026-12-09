// Turns tracked controllers' inputs into actions through the current mapping: core actions drive the Interactor's
// ray pointers (press, grab, step) or the panel placement; app actions go to the app's listeners. Independent of
// WebXR: a frame is a plain description of each controller, so the same rules can be fed by any source.
import type * as THREE from 'three';
import type { Interactor } from './interaction/core/interactor.ts';
import {
  boundAction, CONTROLLER_INPUTS, isCoreControllerAction, parseControllerMapping,
  type ControllerAxisInput, type ControllerButtonInput, type ControllerHand, type ControllerInput, type ControllerMapping,
  DEFAULT_CONTROLLER_MAPPING,
} from './controller-mapping.ts';

/** One controller in one frame. */
export interface ControllerFrame {
  /** its ray pointer id (FIRST_CONTROLLER_ID and below), stable while the controller is present */
  id: number;
  hand: ControllerHand | 'none';
  /** the target ray in world coordinates; null when it has no pose this frame (its hold is kept) */
  ray: THREE.Ray | null;
  /** buttons held down now (thumbstick directions are read from `axes`) */
  pressed: Partial<Record<ControllerButtonInput, boolean>>;
  /** presses that started and ended since the last frame (a tap shorter than a frame), per button */
  taps?: Partial<Record<ControllerButtonInput, number>>;
  /** the press held at the last frame ended and a new one started since (a fast double press), per button */
  repressed?: Partial<Record<ControllerButtonInput, boolean>>;
  /** thumbstick, -1..1: x right positive, y up positive */
  axes: { x: number; y: number };
}

/** An app action: an input bound to an action id that is not a core action. */
export type ControllerActionEvent =
  | { action: string; kind: 'button'; phase: 'pressed' | 'released'; input: ControllerInput; hand: ControllerHand | 'none'; controllerId: number }
  | { action: string; kind: 'axis'; value: number; input: ControllerInput; hand: ControllerHand | 'none'; controllerId: number };

export type ControllerActionListener = (event: ControllerActionEvent) => void;

/** What the core panel actions act on. */
export interface ControllerPanelControl {
  recenterPanel(): void;
  /** moves the panel this many metres farther (negative: nearer) */
  movePanel(deltaM: number): void;
}

/**
 * Thumbstick: a direction counts as pressed past PRESS and released below RELEASE; axes read zero inside DEAD_ZONE.
 * Only the dominant axis presses directions (ties go to y); an axis with a direction held stays dominant until the
 * other one leads it by AXIS_MARGIN.
 */
export const THUMBSTICK = { PRESS: 0.6, RELEASE: 0.4, DEAD_ZONE: 0.15, AXIS_MARGIN: 0.2 } as const;
/** Step actions repeat while their input stays down: first after DELAY seconds, then every INTERVAL seconds. */
export const STEP_REPEAT = { DELAY: 0.4, INTERVAL: 0.12 } as const;
/** move-panel speed at full deflection, metres per second. */
export const MOVE_PANEL_SPEED = 0.5;

const BUTTONS = CONTROLLER_INPUTS.filter((i) => i.kind === 'button').map((i) => i.id) as ControllerButtonInput[];
const AXES = CONTROLLER_INPUTS.filter((i) => i.kind === 'axis').map((i) => i.id) as ControllerAxisInput[];
const GRAB_KINDS = ['grab', 'volume'] as const;

interface Memory {
  hand: ControllerHand | 'none';
  down: Set<ControllerButtonInput>;
  /** the input whose held action (press, grab) owns this pointer's hold, and that action */
  hold: { input: ControllerButtonInput; action: 'press' | 'grab' } | null;
  /** app button actions pressed now: input -> action id */
  appDown: Map<ControllerButtonInput, string>;
  /** app axis actions that last sent a non-zero value: input -> action id */
  appAxis: Map<ControllerAxisInput, string>;
  /** step repeat: seconds until the next repeat, per input */
  repeat: Map<ControllerButtonInput, number>;
}

export class ControllerActions {
  private current: ControllerMapping = DEFAULT_CONTROLLER_MAPPING as ControllerMapping;
  private pending: ControllerMapping | null = null;
  private readonly memory = new Map<number, Memory>();
  private readonly listeners = new Set<ControllerActionListener>();

  private readonly interaction: Interactor;
  private readonly panel: ControllerPanelControl | null;

  constructor(interaction: Interactor, panel: ControllerPanelControl | null = null) {
    this.interaction = interaction;
    this.panel = panel;
  }

  /** The mapping in force (or the one set to apply from the next frame). */
  get mapping(): ControllerMapping {
    return this.pending ?? this.current;
  }

  /** Replaces the mapping from the next frame. Throws (keeping the current one) when it is not a valid mapping. */
  setMapping(mapping: ControllerMapping | string): void {
    this.pending = parseControllerMapping(mapping);
  }

  /** Listens to app actions. Returns an unsubscribe function. */
  onAction(listener: ControllerActionListener): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }

  /** One frame: `controllers` are the controllers present now; any others leave. */
  update(controllers: readonly ControllerFrame[], dt: number): void {
    if (this.pending) { this.applyMapping(this.pending); this.pending = null; }
    const present = new Set<number>();
    for (const c of controllers) {
      present.add(c.id);
      const mem = this.memoryOf(c);
      mem.hand = c.hand;
      if (c.ray) this.interaction.rayMove(c.id, c.ray, 'controller');
      const now = this.buttonsDown(c, mem);
      for (const input of BUTTONS) {
        const was = mem.down.has(input), is = now.has(input);
        const taps = was || is ? 0 : c.taps?.[input] ?? 0;
        if (was && is && c.repressed?.[input]) { this.buttonUp(c, mem, input); this.buttonDown(c, mem, input); }
        else if (!was && is) this.buttonDown(c, mem, input);
        else if (was && !is) this.buttonUp(c, mem, input);
        else if (was && is) this.buttonRepeat(c, mem, input, dt);
        for (let i = 0; i < taps; i++) { this.buttonDown(c, mem, input); this.buttonUp(c, mem, input); }
      }
      mem.down = now;
      for (const input of AXES) this.axis(c, mem, input, input === 'thumbstick-x' ? c.axes.x : c.axes.y, dt);
    }
    for (const id of [...this.memory.keys()]) if (!present.has(id)) this.leave(id);
  }

  /** Every controller leaves: holds end, app actions are released. */
  reset(): void {
    for (const id of [...this.memory.keys()]) this.leave(id);
  }

  private memoryOf(c: ControllerFrame): Memory {
    let m = this.memory.get(c.id);
    if (!m) { m = { hand: c.hand, down: new Set(), hold: null, appDown: new Map(), appAxis: new Map(), repeat: new Map() }; this.memory.set(c.id, m); }
    return m;
  }

  /** Buttons down now, with the thumbstick directions read from the axes (with hysteresis). */
  private buttonsDown(c: ControllerFrame, mem: Memory): Set<ControllerButtonInput> {
    const out = new Set<ControllerButtonInput>();
    for (const [input, on] of Object.entries(c.pressed)) if (on) out.add(input as ControllerButtonInput);
    const dir = (input: ControllerButtonInput, v: number) => { if (v >= (mem.down.has(input) ? THUMBSTICK.RELEASE : THUMBSTICK.PRESS)) out.add(input); };
    // one direction at a time: a diagonal must not step twice as fast, nor press opposite steps that cancel
    const ax = Math.abs(c.axes.x), ay = Math.abs(c.axes.y);
    const xHeld = mem.down.has('thumbstick-right') || mem.down.has('thumbstick-left');
    const yHeld = mem.down.has('thumbstick-up') || mem.down.has('thumbstick-down');
    const useY = xHeld ? ay >= ax + THUMBSTICK.AXIS_MARGIN : yHeld ? ax < ay + THUMBSTICK.AXIS_MARGIN : ay >= ax;
    if (useY) { dir('thumbstick-up', c.axes.y); dir('thumbstick-down', -c.axes.y); }
    else { dir('thumbstick-right', c.axes.x); dir('thumbstick-left', -c.axes.x); }
    return out;
  }

  private buttonDown(c: ControllerFrame, mem: Memory, input: ControllerButtonInput): void {
    const action: string = boundAction(this.current, c.hand, input);
    if (action === 'press' || action === 'grab') {
      if (mem.hold || (!c.ray && !this.interaction.rayPointer(c.id))) return;
      mem.hold = { input, action };
      const ray = c.ray ?? this.interaction.rayPointer(c.id)!.ray;
      this.interaction.rayDown(c.id, ray, action === 'grab' ? { kinds: GRAB_KINDS } : {}, 'controller');
    } else if (action === 'step-up' || action === 'step-down') {
      this.interaction.rayStep(c.id, action === 'step-up' ? 1 : -1);
      mem.repeat.set(input, STEP_REPEAT.DELAY);
    } else if (action === 'recenter-panel') {
      this.panel?.recenterPanel();
    } else if (!isCoreControllerAction(action)) {
      mem.appDown.set(input, action);
      this.emit({ action, kind: 'button', phase: 'pressed', input, hand: c.hand, controllerId: c.id });
    }
  }

  private buttonUp(c: ControllerFrame, mem: Memory, input: ControllerButtonInput): void {
    mem.repeat.delete(input);
    if (mem.hold?.input === input) { mem.hold = null; this.interaction.rayUp(c.id); }
    const app = mem.appDown.get(input);
    if (app !== undefined) {
      mem.appDown.delete(input);
      this.emit({ action: app, kind: 'button', phase: 'released', input, hand: c.hand, controllerId: c.id });
    }
  }

  private buttonRepeat(c: ControllerFrame, mem: Memory, input: ControllerButtonInput, dt: number): void {
    const left = mem.repeat.get(input);
    if (left === undefined) return;
    const action = boundAction(this.current, c.hand, input);
    if (action !== 'step-up' && action !== 'step-down') { mem.repeat.delete(input); return; }
    let next = left - dt;
    if (next <= 0) {
      // at most one step per frame: a long frame (a hitch, a hidden tab) must not throw the control across its range
      this.interaction.rayStep(c.id, action === 'step-up' ? 1 : -1);
      next += STEP_REPEAT.INTERVAL;
      if (next <= 0) next = STEP_REPEAT.INTERVAL;
    }
    mem.repeat.set(input, next);
  }

  private axis(c: ControllerFrame, mem: Memory, input: ControllerAxisInput, raw: number, dt: number): void {
    const value = Math.abs(raw) < THUMBSTICK.DEAD_ZONE ? 0 : Math.max(-1, Math.min(1, raw));
    const action = boundAction(this.current, c.hand, input);
    if (action === 'move-panel') {
      if (value !== 0) this.panel?.movePanel(value * MOVE_PANEL_SPEED * dt);
      return;
    }
    if (isCoreControllerAction(action)) return;
    if (value !== 0) {
      mem.appAxis.set(input, action);
      this.emit({ action, kind: 'axis', value, input, hand: c.hand, controllerId: c.id });
    } else if (mem.appAxis.has(input)) {
      mem.appAxis.delete(input);
      this.emit({ action, kind: 'axis', value: 0, input, hand: c.hand, controllerId: c.id });
    }
  }

  /** A new mapping: holds, pressed app actions and moving app axes whose binding changed end now. */
  private applyMapping(next: ControllerMapping): void {
    for (const [id, mem] of this.memory) {
      if (mem.hold && boundAction(next, mem.hand, mem.hold.input) !== mem.hold.action) { mem.hold = null; this.interaction.rayUp(id); }
      for (const [input, action] of [...mem.appDown]) {
        if (boundAction(next, mem.hand, input) === action) continue;
        mem.appDown.delete(input);
        this.emit({ action, kind: 'button', phase: 'released', input, hand: mem.hand, controllerId: id });
      }
      for (const [input, action] of [...mem.appAxis]) {
        if (boundAction(next, mem.hand, input) === action) continue;
        mem.appAxis.delete(input);
        this.emit({ action, kind: 'axis', value: 0, input, hand: mem.hand, controllerId: id });
      }
      for (const input of [...mem.repeat.keys()]) if (boundAction(next, mem.hand, input) !== boundAction(this.current, mem.hand, input)) mem.repeat.delete(input);
    }
    this.current = next;
  }

  private leave(id: number): void {
    const mem = this.memory.get(id);
    this.memory.delete(id);
    if (mem) {
      for (const [input, action] of mem.appDown) this.emit({ action, kind: 'button', phase: 'released', input, hand: mem.hand, controllerId: id });
      for (const [input, action] of mem.appAxis) this.emit({ action, kind: 'axis', value: 0, input, hand: mem.hand, controllerId: id });
    }
    this.interaction.rayLeave(id);
  }

  private emit(e: ControllerActionEvent): void {
    for (const fn of this.listeners) {
      try { fn(e); } catch (error) { console.warn('[runtime] a controller action listener failed:', error); }
    }
  }
}
