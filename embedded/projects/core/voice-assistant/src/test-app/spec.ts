import type { ControlKind, ControlOption, ControlRange, VoiceAction } from '../types.ts';

/**
 * What the Gift Workshop shows, as data. The app draws it with UI Kit controls; the replay and the accuracy run build the same
 * steps in memory from it, so a phrase is checked against exactly what the app declares.
 */
export interface ControlSpec {
  id: string; kind: ControlKind; label: string; options?: readonly ControlOption[]; range?: ControlRange;
  initial?: number | boolean | string; aliases?: readonly string[]; required?: boolean; submit?: boolean;
  window?: string; dismiss?: boolean; guarded?: boolean; step?: number;
}
export interface SceneSpec { id: SceneId; title: string; controls: readonly ControlSpec[] }
/** The six steps, and the order dialog that opens over Review. */
export type SceneId = 'gift' | 'customize' | 'card' | 'delivery' | 'review' | 'review-dialog' | 'done';
export const STEP_SCENES = ['gift', 'customize', 'card', 'delivery', 'review', 'done'] as const satisfies readonly SceneId[];
export const STEP_NAMES = ['Gift', 'Customize', 'Card', 'Delivery', 'Review', 'Done'] as const;

export const GIFTS = [
  { value: 'train', label: 'Wooden train', caption: 'Hand-painted, 3 wheels a side', aliases: ['train', 'toy', 'wooden toy', 'поезд', 'паровоз', 'поїзд', 'потяг', 'pociąg', 'ciuchc', 'zug', 'eisenbahn', 'holzzug'] },
  { value: 'bear', label: 'Teddy bear', caption: 'Soft, with a scarf', aliases: ['bear', 'teddy', 'медвед', 'мишк', 'ведмед', 'miś', 'misia', 'misi', 'teddybär', 'bär'] },
  { value: 'box', label: 'Gift box', caption: 'A surprise inside', aliases: ['box', 'коробк', 'pudeł', 'pudełk', 'schachtel', 'geschenkbox'] },
] as const;
export const COLORS = [
  { value: 'red', label: 'Red', hex: '#d9443b', aliases: ['красн', 'червон', 'czerwon', 'rot'] },
  { value: 'gold', label: 'Gold', hex: '#d8a93b', aliases: ['золот', 'złot', 'golden'] },
  { value: 'blue', label: 'Blue', hex: '#4a7dff', aliases: ['син', 'голуб', 'блакит', 'niebiesk', 'blau'] },
  { value: 'green', label: 'Green', hex: '#3fa66b', aliases: ['зелен', 'зелён', 'zielon', 'grün'] },
] as const;
export const RIBBONS = [
  { value: 'none', label: 'None', aliases: ['no ribbon', 'without ribbon', 'без ленты', 'без стрічки', 'bez wstążki', 'ohne band', 'ohne schleife', 'kein band'] },
  { value: 'silk', label: 'Silk', aliases: ['шелк', 'шёлк', 'шовк', 'jedwab', 'seide'] },
  { value: 'gold', label: 'Gold', aliases: ['золот', 'złot', 'golden'] },
  { value: 'striped', label: 'Striped', aliases: ['полос', 'смугаст', 'pasiast', 'w paski', 'gestreift'] },
] as const;
export const PACKS = [
  { value: 'box', label: 'Box', aliases: ['cardboard', 'коробк', 'karton', 'pudełk', 'schachtel'] },
  { value: 'bag', label: 'Bag', aliases: ['пакет', 'торб', 'torb', 'tüte', 'tasche'] },
  { value: 'paper', label: 'Paper', aliases: ['wrapping paper', 'бумаг', 'папір', 'papier'] },
] as const;
export const STYLES = [
  { value: 'classic', label: 'Classic', aliases: ['классич', 'класич', 'klasycz', 'klassisch'] },
  { value: 'festive', label: 'Festive', aliases: ['праздн', 'святков', 'świąteczn', 'festlich'] },
  { value: 'minimal', label: 'Minimal', aliases: ['минимал', 'мінімал', 'minimaln', 'schlicht'] },
] as const;

/** A text field, by the id it is declared with, the key its text is kept under and the step it is on. */
export const FIELDS = [
  { id: 'to', label: 'To', scene: 'card', placeholder: 'Who it is for', aliases: ['recipient on the card', 'кому', 'для кого', 'dla kogo', 'für wen'] },
  { id: 'from', label: 'From', scene: 'card', placeholder: 'Your name', aliases: ['sender', 'от кого', 'від кого', 'od kogo', 'von wem'] },
  { id: 'message', label: 'Message', scene: 'card', placeholder: 'Say or type a few words', aliases: ['сообщени', 'сообщение', 'сообщения', 'повідомлен', 'повідомлення', 'текст', 'wiadomoś', 'wiadomość', 'wiadomości', 'nachricht', 'nachrichtenfeld', 'text'] },
  { id: 'recipient-name', label: 'Recipient name', scene: 'delivery', placeholder: 'First and last name', aliases: ['recipient', 'name', 'получател', 'отримувач', 'odbiorc', 'empfänger'] },
  { id: 'street-address', label: 'Street address', scene: 'delivery', placeholder: 'House number and street', aliases: ['street', 'address', 'улиц', 'адрес', 'вулиц', 'ulic', 'adres', 'straße', 'adresse'] },
  { id: 'city', label: 'City', scene: 'delivery', placeholder: '', aliases: ['город', 'города', 'місто', 'міста', 'miasto', 'miasta', 'stadt', 'stadtfeld'] },
  { id: 'postal-code', label: 'Postal code', scene: 'delivery', placeholder: '', aliases: ['postcode', 'post code', 'zip', 'индекс', 'kod pocztowy', 'postleitzahl', 'plz'] },
  { id: 'country', label: 'Country', scene: 'delivery', placeholder: '', aliases: ['страна', 'країна', 'kraj', 'land'] },
] as const;
/** The most gifts one order takes, by voice and by the stepper's buttons. */
export const QUANTITY_MAX = 99;

/** The fields a step must have filled before Continue moves on. */
export const REQUIRED = new Set(['to', 'from', 'recipient-name', 'street-address', 'city', 'postal-code', 'country']);

const choice = (items: readonly { value: string; label: string; aliases: readonly string[] }[]): ControlOption[] => items.map(({ value, label, aliases }) => ({ value, label, aliases }));

const CONTINUE: ControlSpec = { id: 'continue', kind: 'button', label: 'Continue', aliases: ['next', 'далее', 'дальше', 'далі', 'следующ', 'продолж', 'продовж', 'наступн', 'dalej', 'następn', 'kontynu', 'weiter', 'nächst'] };
/** Continue on a step with required fields: voice refuses it, and names what is missing, while one is empty. */
const SUBMIT: ControlSpec = { ...CONTINUE, submit: true };
const BACK: ControlSpec = { id: 'back', kind: 'button', label: 'Back', aliases: ['previous', 'назад', 'wstecz', 'wróć', 'cofnij się', 'zurück'] };
const text = (field: (typeof FIELDS)[number]): ControlSpec => ({ id: field.id, kind: 'text', label: field.label, aliases: field.aliases, required: REQUIRED.has(field.id), initial: '' });
const EDIT_WORDS: Record<string, readonly string[]> = {
  gift: ['измени подарок', 'зміни подарунок', 'zmień prezent', 'ändere das geschenk'],
  customize: ['измени настройки', 'зміни налаштування', 'zmień ustawienia', 'ändere die anpassung'],
  card: ['измени открытку', 'зміни листівку', 'zmień kartkę', 'ändere die karte'],
  delivery: ['измени доставку', 'зміни доставку', 'zmień dostawę', 'ändere die lieferung', 'edit the address', 'change the address'],
};
const edit = (name: string): ControlSpec => ({ id: `edit-${name}`, kind: 'button', label: `Edit ${name}`, aliases: [`edit the ${name}`, `change the ${name}`, ...EDIT_WORDS[name]] });

export const SCENES: readonly SceneSpec[] = [
  { id: 'gift', title: 'Gift', controls: [
    { id: 'gift', kind: 'choice', label: 'Gift', aliases: ['present', 'подар', 'prezent', 'geschenk'], initial: '', options: choice(GIFTS) },
    CONTINUE,
  ] },
  { id: 'customize', title: 'Customize', controls: [
    { id: 'color', kind: 'choice', label: 'Color', aliases: ['colour', 'цвет', 'колір', 'kolor', 'farbe'], initial: 'gold', options: choice(COLORS) },
    { id: 'size', kind: 'slider', label: 'Size', aliases: ['размер', 'розмір', 'rozmiar', 'größe'], initial: 5, range: { min: 1, max: 10, step: 1 } },
    { id: 'ribbon', kind: 'choice', label: 'Ribbon', aliases: ['лент', 'стрічк', 'wstążk', 'band', 'schleife'], initial: 'silk', options: choice(RIBBONS) },
    { id: 'packaging', kind: 'choice', label: 'Packaging', aliases: ['упаков', 'пакуван', 'opakowani', 'verpackung'], initial: 'box', options: choice(PACKS) },
    { id: 'decoration', kind: 'toggle', label: 'Decoration', aliases: ['decorations', 'украшени', 'прикрас', 'ozdob', 'dekoration', 'deko'], initial: true },
    { id: 'reset', kind: 'button', label: 'Reset', aliases: ['сброс', 'сбрось', 'скинути', 'resetuj', 'zurücksetzen'] },
    BACK, CONTINUE,
  ] },
  { id: 'card', title: 'Card', controls: [
    ...FIELDS.filter(field => field.scene === 'card').map(text),
    { id: 'card-style', kind: 'choice', label: 'Card style', aliases: ['style', 'стиль', 'styl', 'stil'], initial: 'classic', options: choice(STYLES) },
    BACK, SUBMIT,
  ] },
  { id: 'delivery', title: 'Delivery', controls: [...FIELDS.filter(field => field.scene === 'delivery').map(text), BACK, SUBMIT] },
  { id: 'review', title: 'Review', controls: [
    edit('gift'), edit('customize'), edit('card'), edit('delivery'),
    { id: 'quantity', kind: 'slider', label: 'Quantity', aliases: ['how many', 'them', 'piece', 'количеств', 'штук', 'шт', 'кількість', 'ilość', 'sztuk', 'anzahl', 'stück'], initial: 1, range: { min: 1, max: QUANTITY_MAX, step: 1, nudge: 1 } },
    BACK,
    { id: 'confirm-order', kind: 'button', label: 'Confirm order', aliases: ['confirm', 'order', 'заказ', 'замов', 'zamów', 'potwierdź', 'bestell', 'bestätig'] },
  ] },
  { id: 'review-dialog', title: 'Place the order?', controls: [
    { id: 'order-place-order', kind: 'button', label: 'Place order', window: 'order', guarded: true,
      aliases: ['place it', 'place the order', 'yes place', 'confirm', 'оформ', 'подтверд', 'розмісти', 'підтверд', 'złóż', 'potwierdź', 'bestell', 'bestätig'] },
    { id: 'order-cancel', kind: 'button', label: 'Cancel', window: 'order', dismiss: true, aliases: ['cancel', 'no thanks', 'не надо', 'отказ', 'не треба', 'відмов', 'anuluj', 'abbrechen'] },
  ] },
  { id: 'done', title: 'Done', controls: [{ id: 'start-again', kind: 'button', label: 'Start again', aliases: ['again', 'заново', 'знову', 'знов', 'jeszcze raz', 'noch einmal', 'neu starten'] }] },
];

/** What a person says to go back to a step already reached, by its name. */
export const GO_WORDS: readonly (readonly string[])[] = [
  ['go to gift', 'go to the gift', 'back to the gift', 'back to gift', 'change the gift', 'другой подарок', 'к подарку', 'до подарунка', 'zmień prezent', 'zurück zum geschenk', 'wróć do prezentu', 'повернись до подарунка', 'вернись к подарку'],
  ['go to customize', 'back to customize', 'customize', 'настрой', 'налашту', 'dostosuj', 'anpassen'],
  ['go to card', 'go to the card', 'back to the card', 'back to card', 'к открытке', 'до листівки', 'do kartki', 'zur karte', 'открой карточку', 'открой открытку', 'відкрий листівку', 'otwórz kartkę', 'öffne die karte'],
  ['go to delivery', 'back to delivery', 'delivery', 'к доставке', 'доставк', 'dostaw', 'lieferung', 'versand'],
  ['go to review', 'back to review', 'review', 'к проверке', 'до перевірки', 'podsumowani', 'übersicht'],
];

/** Every step's name, and the words a person says to go back to it: the step bar declares one button for each. */
export const STEP_BUTTONS = STEP_NAMES.map((name, index) => ({ id: `steps-${name.toLowerCase()}`, label: name, aliases: GO_WORDS[index] ?? [], step: index + 1 }));

/** Why a step not reached yet cannot be opened, as the step bar tells voice: what to do first. */
export const stepWhy = (index: number, gift: string) => gift ? `${STEP_NAMES[index]} opens after ${STEP_NAMES[index - 1]}` : 'Choose a gift first';

/** The one action no control owns. The app declares it through the registration API with `useVoiceAction`. */
export const START_OVER: Pick<VoiceAction, 'id' | 'description' | 'aliases' | 'guarded'> = {
  id: 'start_over', guarded: true, description: 'Put every choice back to how it began and return to the first step.',
  aliases: ['start over', 'reset everything', 'reset all', 'сначала', 'сбрось всё', 'спочатку', 'скинь усе', 'od nowa', 'zresetuj wszystko', 'von vorn', 'setze alles'],
};

export const sceneSpec = (id: SceneId) => SCENES.find(scene => scene.id === id)!;
