import type { CheckedAction } from './types.ts';
import type { VoiceRegistry } from './registry.ts';
import { describe } from './validator.ts';

interface UndoGroup { descriptions: string[]; restores: Array<() => void>; stuck: string[] }

/**
 * Runs checked actions through the control's own `perform`, the path a click takes, and remembers how to put each back. One
 * sentence is one undo step, however many actions it ran, so "gold and next" is taken back together.
 */
export class Executor {
  private readonly history: UndoGroup[] = [];
  constructor(private readonly registry: VoiceRegistry, private readonly limit = 50) {}

  run(actions: readonly CheckedAction[]): string[] {
    const group: UndoGroup = { descriptions: [], restores: [], stuck: [] };
    for (const action of actions) {
      if (action.kind === 'undo') continue;
      const text = describe(action);
      group.descriptions.push(text);
      if (action.kind === 'custom') {
        const { args } = action;
        if (action.action.undo) group.restores.push(() => action.action.undo!(args)); else group.stuck.push(text);
        action.action.perform(args);
        continue;
      }
      const { control, action: what } = action;
      const before = control.read().value;
      switch (what.type) {
        case 'set': if (typeof before === 'number') group.restores.push(() => control.perform({ type: 'set', value: before })); break;
        case 'choose': if (typeof before === 'string') group.restores.push(() => control.perform({ type: 'choose', option: before })); break;
        case 'toggle': if (typeof before === 'boolean') group.restores.push(() => control.perform({ type: 'toggle', on: before })); break;
        case 'fill': group.restores.push(() => control.perform({ type: 'fill', text: typeof before === 'string' ? before : '' })); break;
        case 'open': group.restores.push(() => control.perform({ type: 'close' })); break;
        case 'close': group.restores.push(() => control.perform({ type: 'open' })); break;
        case 'activate': group.stuck.push(text); break;
      }
      control.perform(what);
      this.registry.setRecent(control.id);
    }
    if (group.descriptions.length) {
      this.history.push(group);
      if (this.history.length > this.limit) this.history.shift();
    }
    return group.descriptions;
  }

  /** Takes back the last sentence's changes. Returns what was undone, or null with the reason when there is nothing. */
  undo(): { description: string } | { refusal: string } {
    const group = this.history.pop();
    if (!group) return { refusal: 'There is nothing to undo' };
    for (const restore of group.restores.reverse()) restore();
    const kept = group.stuck.length ? `; ${group.stuck.join(', ')} cannot be taken back` : '';
    return { description: `Undid ${group.descriptions.join(' and ')}${kept}` };
  }

  get depth(): number { return this.history.length; }
}
