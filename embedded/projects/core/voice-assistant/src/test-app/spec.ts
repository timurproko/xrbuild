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
    { id: 'color', kind: 'choice', label: 'Color', aliases: ['colour', 'цвет', 'колір', 'kolor', 'farbe'], initial: 'red', options: [
      { value: 'red', label: 'Red', aliases: ['красн', 'червон', 'czerwon', 'rot'] }, { value: 'gold', label: 'Gold', aliases: ['золот', 'złot'] },
      { value: 'blue', label: 'Blue', aliases: ['син', 'nieb', 'blau'] }, { value: 'green', label: 'Green', aliases: ['зелен', 'zielon', 'grün'] }] },
    { id: 'size', kind: 'slider', label: 'Size', aliases: ['размер', 'розмір', 'rozmiar', 'größe'], initial: 40, range: { min: 0, max: 100, step: 1, unit: '%' } },
    { id: 'ribbon', kind: 'choice', label: 'Ribbon', aliases: ['лент', 'стрічк', 'wstąż', 'band', 'schleife'], initial: 'silk', options: [
      { value: 'none', label: 'None', aliases: ['no ribbon', 'без', 'bez', 'kein', 'ohne'] }, { value: 'silk', label: 'Silk', aliases: ['шелк', 'шовк', 'jedwab', 'seide'] },
      { value: 'gold', label: 'Gold', aliases: ['золот', 'złot'] }] },
    { id: 'gift-wrap', kind: 'toggle', label: 'Gift wrap', aliases: ['wrap', 'упаков', 'пакуван', 'papier', 'opakow', 'einpack', 'geschenkpapier'], initial: false },
    { id: 'glow', kind: 'slider', label: 'Glow', aliases: ['свеч', 'світін', 'blask', 'leucht'], initial: 50, range: { min: 0, max: 100, step: 1, unit: '%' } },
    { id: 'turn', kind: 'choice', label: 'Turn', initial: 'free', options: [{ value: 'free', label: 'Full' }, { value: 'x', label: 'X' }, { value: 'y', label: 'Y' }, { value: 'z', label: 'Z' }] },
    { id: 'next', kind: 'button', label: 'Next', aliases: ['continue', 'дальше', 'следующ', 'продолж', 'продовж', 'наступн', 'dalej', 'następn', 'kontynu', 'weiter', 'nächst'] },
  ] },
  { id: 'review', title: 'Review the order', controls: [
    { id: 'quantity', kind: 'slider', label: 'Quantity', aliases: ['them', 'piece', 'штук', 'шт', 'sztuk', 'stück'], initial: 1, range: { min: 1, max: 5, step: 1 } },
    { id: 'gift-card', kind: 'toggle', label: 'Gift card', aliases: ['card', 'открытк', 'листів', 'kartk', 'karte'], initial: false },
    { id: 'back', kind: 'button', label: 'Back', aliases: ['назад', 'wróć', 'zurück'] },
    { id: 'order', kind: 'button', label: 'Order', aliases: ['заказ', 'замов', 'zamów', 'złóż', 'bestell'] },
    { id: 'confirmation', kind: 'dialog', label: 'Order placed', aliases: ['confirm', 'подтвержд', 'підтвердж', 'potwierdz', 'bestätig'], initial: false },
  ] },
];

/** The one action no control owns. The app declares it through the registration API with `useVoiceAction`. */
export const START_OVER: Pick<VoiceAction, 'id' | 'description' | 'aliases'> = {
  id: 'start_over', description: 'Put every choice back to how it began and return to the first step.',
  aliases: ['start over', 'reset', 'сначала', 'сбрось', 'спочатку', 'скинь', 'od nowa', 'zresetuj', 'von vorn', 'setze alles'],
};

export const sceneSpec = (id: SceneId) => SCENES.find(scene => scene.id === id)!;
