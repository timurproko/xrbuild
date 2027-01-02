import { VoiceRegistry } from '../registry.ts';
import type { ControlAction, ControlState, VoiceControl } from '../types.ts';
import { FIELDS, REQUIRED, SCENES, STEP_BUTTONS, STEP_NAMES, STEP_SCENES, START_OVER, sceneSpec, stepWhy, type ControlSpec, type SceneId } from './spec.ts';

const ALL = SCENES.flatMap(scene => scene.controls);
const byId = (id: string) => ALL.find(control => control.id === id)!;
const CUSTOMIZE = ['color', 'size', 'ribbon', 'packaging', 'decoration'];
const stepOf = (scene: SceneId) => scene === 'review-dialog' ? 4 : STEP_SCENES.indexOf(scene);

/**
 * The Gift Workshop held in memory: the same controls, labels, options and ranges the app declares, with values that change when
 * an action is performed and the same rules for Continue, Back, the step bar and the order dialog. Replay and the accuracy run use
 * it so a phrase never touches the live app.
 */
export class SimulatedApp {
  readonly registry = new VoiceRegistry();
  readonly values = new Map<string, number | boolean | string | undefined>();
  hover: string | undefined;
  private scene: SceneId = 'gift';
  private reached = 0;
  private readonly unregister = new Map<string, () => void>();

  constructor(scene: SceneId = 'gift', overrides: Record<string, number | boolean | string> = {}, hover?: string) {
    for (const spec of ALL) this.values.set(spec.id, spec.initial);
    for (const [id, value] of Object.entries(overrides)) this.values.set(id, value);
    this.hover = hover;
    this.reached = Math.max(0, stepOf(scene));
    this.registry.registerAction({ ...START_OVER, perform: () => this.startOver() });
    this.show(scene);
  }

  get current(): SceneId { return this.scene; }
  value(id: string) { return this.values.get(id); }

  show(scene: SceneId) {
    this.scene = scene;
    this.reached = Math.max(this.reached, stepOf(scene));
    this.registry.setScene(scene);
    if (scene !== 'review-dialog' && this.registry.focus) this.registry.setFocus(undefined);
    // A step that is no longer shown has its controls removed and the new one's declared; the order dialog stands over Review.
    const shown = new Set([...sceneSpec(scene).controls, ...(scene === 'review-dialog' ? sceneSpec('review').controls : []), ...STEP_BUTTONS.map(step => this.stepSpec(step.id))].map(control => control.id));
    for (const id of [...this.unregister.keys()]) if (!shown.has(id)) { this.unregister.get(id)!(); this.unregister.delete(id); }
    for (const spec of [...sceneSpec(scene).controls, ...(scene === 'review-dialog' ? sceneSpec('review').controls : []), ...STEP_BUTTONS.map(step => this.stepSpec(step.id))]) {
      if (!this.unregister.has(spec.id)) this.unregister.set(spec.id, this.registry.registerControl(this.controlOf(spec)));
    }
  }

  private stepSpec(id: string): ControlSpec {
    const step = STEP_BUTTONS.find(candidate => candidate.id === id)!;
    return { id, kind: 'button', label: step.label, aliases: step.aliases, step: step.step };
  }

  private goto(step: number) {
    if (step < 0 || step > 5 || step > this.reached + 1 && step !== 5) return;
    this.show(STEP_SCENES[step]);
  }

  private missing(): string[] {
    const step = stepOf(this.scene);
    if (step === 0) return this.values.get('gift') ? [] : ['gift'];
    return FIELDS.filter(field => field.scene === STEP_SCENES[step] && REQUIRED.has(field.id) && !String(this.values.get(field.id) ?? '').trim()).map(field => field.id);
  }

  private startOver() {
    for (const spec of ALL) this.values.set(spec.id, spec.initial);
    this.reached = 0;
    this.show('gift');
  }

  /** Why a step of the bar cannot be pressed, as the app's step bar says it. */
  private why(spec: ControlSpec): string | undefined {
    const step = STEP_BUTTONS.findIndex(candidate => candidate.id === spec.id);
    if (step < 0 || this.enabled(spec)) return undefined;
    if (step === stepOf(this.scene)) return `You are on ${STEP_NAMES[step]} already`;
    return step > this.reached ? stepWhy(step, String(this.values.get('gift') ?? '')) : undefined;
  }

  private enabled(spec: ControlSpec): boolean {
    const step = STEP_BUTTONS.findIndex(candidate => candidate.id === spec.id);
    if (step >= 0) return step <= this.reached && step !== stepOf(this.scene) && this.scene !== 'done' && this.scene !== 'review-dialog';
    return !(this.scene === 'review-dialog' && sceneSpec('review').controls.includes(spec));
  }

  private press(id: string) {
    switch (id) {
      case 'continue': if (!this.missing().length) this.goto(stepOf(this.scene) + 1); break;
      case 'back': this.goto(stepOf(this.scene) - 1); break;
      case 'reset': for (const key of CUSTOMIZE) this.values.set(key, byId(key).initial); break;
      case 'confirm-order': this.show('review-dialog'); break;
      case 'order-cancel': this.show('review'); break;
      case 'order-place-order': this.show('done'); break;
      case 'start-again': this.startOver(); break;
      default:
        if (id.startsWith('edit-')) this.goto(['gift', 'customize', 'card', 'delivery'].indexOf(id.slice(5)));
        else if (id.startsWith('steps-')) this.goto(STEP_BUTTONS.findIndex(step => step.id === id));
    }
  }

  private controlOf(spec: ControlSpec): VoiceControl {
    const { id } = spec;
    return {
      id, kind: spec.kind, label: spec.label, options: spec.options, range: spec.range, aliases: spec.aliases, required: spec.required, submit: spec.submit,
      window: spec.window, dismiss: spec.dismiss, guarded: spec.guarded, step: spec.step,
      read: (): ControlState => ({ value: this.values.get(id), enabled: this.enabled(spec), visible: true, hover: this.hover === id, why: this.why(spec), ...(spec.kind === 'text' ? { focus: this.registry.focus === id } : {}) }),
      perform: (action: ControlAction) => {
        switch (action.type) {
          case 'set': this.values.set(id, action.value); break;
          case 'choose': this.values.set(id, action.option); break;
          case 'toggle': this.values.set(id, action.on); break;
          case 'open': if (spec.kind === 'text') this.registry.setFocus(id); else this.values.set(id, true); break;
          case 'close': if (spec.kind === 'text') this.registry.setFocus(undefined); else this.values.set(id, false); break;
          case 'fill': this.values.set(id, action.text); break;
          case 'activate': this.press(id); break;
        }
      },
    };
  }
}
