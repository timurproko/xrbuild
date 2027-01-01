import { VoiceRegistry } from '../registry.ts';
import type { ControlAction, ControlState, VoiceControl } from '../types.ts';
import { SCENES, START_OVER, sceneSpec, type SceneId } from './spec.ts';

/**
 * The test app's two screens held in memory: the same controls, labels, options and ranges the app declares, with values that
 * change when an action is performed. Replay and the accuracy run use it so a phrase never touches the live app.
 */
export class SimulatedApp {
  readonly registry = new VoiceRegistry();
  readonly values = new Map<string, number | boolean | string | undefined>();
  hover: string | undefined;
  private scene: SceneId = 'design';
  private readonly unregister = new Map<string, () => void>();

  constructor(scene: SceneId = 'design', overrides: Record<string, number | boolean | string> = {}, hover?: string) {
    for (const spec of SCENES.flatMap(s => s.controls)) this.values.set(spec.id, spec.initial);
    for (const [id, value] of Object.entries(overrides)) this.values.set(id, value);
    this.hover = hover;
    this.registry.registerAction({ ...START_OVER, perform: () => this.startOver() });
    this.show(scene);
  }

  show(scene: SceneId) {
    this.scene = scene;
    this.registry.setScene(scene);
    // Controls of the scene that is no longer shown are removed, those of the new one declared.
    for (const spec of SCENES.flatMap(s => s.controls)) {
      const live = sceneSpec(scene).controls.some(c => c.id === spec.id);
      if (!live) this.unregister.get(spec.id)?.();
      else if (!this.registry.control(spec.id)) this.unregister.set(spec.id, this.registry.registerControl(this.controlOf(spec.id)));
    }
  }
  get current(): SceneId { return this.scene; }
  value(id: string) { return this.values.get(id); }

  private startOver() {
    for (const spec of SCENES.flatMap(s => s.controls)) this.values.set(spec.id, spec.initial);
    this.show('design');
  }

  private controlOf(id: string): VoiceControl {
    const spec = SCENES.flatMap(s => s.controls).find(c => c.id === id)!;
    return {
      id: spec.id, kind: spec.kind, label: spec.label, options: spec.options, range: spec.range, aliases: spec.aliases,
      read: (): ControlState => ({ value: this.values.get(id), enabled: true, visible: true, hover: this.hover === id }),
      perform: (action: ControlAction) => {
        switch (action.type) {
          case 'set': this.values.set(id, action.value); break;
          case 'choose': this.values.set(id, action.option); break;
          case 'toggle': this.values.set(id, action.on); break;
          case 'open': this.values.set(id, true); break;
          case 'close': this.values.set(id, false); break;
          case 'activate':
            if (id === 'next') this.show('review');
            else if (id === 'back') this.show('design');
            else if (id === 'order') { this.values.set('confirmation', true); }
            break;
        }
      },
    };
  }
}
