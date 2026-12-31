import type { ControlKind, ControlOption, ControlRange, VoiceAction } from '../types.ts';

/**
 * What the test app shows, as data. The app draws it with UI Kit controls; the replay and the accuracy run build the same
 * screens in memory from it, so a phrase is checked against exactly what the app declares.
 */
export interface ControlSpec {
  id: string; kind: ControlKind; label: string; options?: readonly ControlOption[]; range?: ControlRange;
  initial?: number | boolean | string; aliases?: readonly string[];
}
export interface SceneSpec { id: SceneId; title: string; controls: readonly ControlSpec[] }
export type SceneId = 'design' | 'review';

export const SCENES: readonly SceneSpec[] = [
  { id: 'design', title: 'Design a gift', controls: [
    { id: 'color', kind: 'choice', label: 'Color', initial: 'red', options: [{ value: 'red', label: 'Red' }, { value: 'gold', label: 'Gold' }, { value: 'blue', label: 'Blue' }, { value: 'green', label: 'Green' }] },
    { id: 'size', kind: 'slider', label: 'Size', initial: 40, range: { min: 0, max: 100, step: 1, unit: '%' } },
    { id: 'ribbon', kind: 'choice', label: 'Ribbon', initial: 'silk', options: [{ value: 'none', label: 'None' }, { value: 'silk', label: 'Silk' }, { value: 'gold', label: 'Gold' }] },
    { id: 'gift-wrap', kind: 'toggle', label: 'Gift wrap', initial: false },
    { id: 'glow', kind: 'slider', label: 'Glow', initial: 50, range: { min: 0, max: 100, step: 1, unit: '%' } },
    { id: 'turn', kind: 'choice', label: 'Turn', initial: 'free', options: [{ value: 'free', label: 'Full' }, { value: 'x', label: 'X' }, { value: 'y', label: 'Y' }, { value: 'z', label: 'Z' }] },
    { id: 'next', kind: 'button', label: 'Next' },
  ] },
  { id: 'review', title: 'Review the order', controls: [
    { id: 'quantity', kind: 'slider', label: 'Quantity', initial: 1, range: { min: 1, max: 5, step: 1 } },
    { id: 'gift-card', kind: 'toggle', label: 'Gift card', initial: false },
    { id: 'back', kind: 'button', label: 'Back' },
    { id: 'order', kind: 'button', label: 'Order' },
    { id: 'confirmation', kind: 'dialog', label: 'Order placed', initial: false },
  ] },
];

/** The one action no control owns. The app declares it through the registration API with `useVoiceAction`. */
export const START_OVER: Pick<VoiceAction, 'id' | 'description'> = { id: 'start_over', description: 'Put every choice back to how it began and return to the first step.' };

export const sceneSpec = (id: SceneId) => SCENES.find(scene => scene.id === id)!;
