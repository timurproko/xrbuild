import type { VoiceAction, VoiceControl } from './types.ts';

const ID = /^[a-z][a-z0-9-]*$/;
const ACTION_ID = /^[a-z][a-z0-9_]*$/;

/**
 * The controls and actions an app declared, and the scene it is in. Plain data with change notices: the React hook and the
 * adapters write to it; the assistant reads it once per sentence. Each app mounts its own, so two apps never share one.
 */
export class VoiceRegistry {
  private readonly controls = new Map<string, VoiceControl>();
  private readonly actions = new Map<string, VoiceAction>();
  private readonly listeners = new Set<() => void>();
  private sceneId = 'main';
  private focusedId: string | undefined;
  private recentId: string | undefined;

  /** Declares a control until the returned function is called. A second control with the same id replaces the first. */
  registerControl(control: VoiceControl): () => void {
    if (!ID.test(control.id)) throw new Error(`Voice control id "${control.id}" must be lower-case words joined by "-"`);
    this.controls.set(control.id, control);
    this.changed();
    return () => { if (this.controls.get(control.id) === control) { this.controls.delete(control.id); this.changed(); } };
  }

  registerAction(action: VoiceAction): () => void {
    if (!ACTION_ID.test(action.id) || ['press', 'set_value', 'change_value', 'choose', 'switch', 'open', 'close', 'fill', 'undo'].includes(action.id)) {
      throw new Error(`Voice action id "${action.id}" must be lower-case words joined by "_" and not a built-in action`);
    }
    this.actions.set(action.id, action);
    this.changed();
    return () => { if (this.actions.get(action.id) === action) { this.actions.delete(action.id); this.changed(); } };
  }

  /** Names the scene the app shows (its step or screen). Controls the app does not mount in it are simply absent. */
  setScene(scene: string): void { if (scene !== this.sceneId) { this.sceneId = scene; this.changed(); } }
  get scene(): string { return this.sceneId; }

  setFocus(id: string | undefined): void { if (id !== this.focusedId) { this.focusedId = id; this.changed(); } }
  get focus(): string | undefined { return this.focusedId; }

  /** Remembers the control the last command changed. */
  setRecent(id: string | undefined): void { this.recentId = id; }
  get recent(): string | undefined { return this.recentId; }

  /**
   * The controls of the window open on screen, or `undefined` when none is: a control with a `window` that is visible and, for
   * a dialog, open. The first window declared wins when two are open.
   */
  openWindow(): VoiceControl[] | undefined {
    const shown = (control: VoiceControl) => { const state = control.read(); return state.visible && (control.kind !== 'dialog' || state.value === true); };
    const first = this.allControls().find(control => control.window !== undefined && shown(control));
    return first ? this.allControls().filter(control => control.window === first.window && shown(control)) : undefined;
  }

  control(id: string): VoiceControl | undefined { return this.controls.get(id); }
  allControls(): VoiceControl[] { return [...this.controls.values()]; }
  action(id: string): VoiceAction | undefined { return this.actions.get(id); }
  allActions(): VoiceAction[] { return [...this.actions.values()]; }

  subscribe(listener: () => void): () => void { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private changed(): void { for (const listener of this.listeners) listener(); }
}
