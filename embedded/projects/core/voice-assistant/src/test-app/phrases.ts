import type { RawCall } from '../types.ts';
import type { SceneId } from './spec.ts';

export type Language = 'en' | 'ru' | 'uk' | 'pl' | 'de';
export const LANGUAGES: readonly Language[] = ['en', 'ru', 'uk', 'pl', 'de'];
export const LANGUAGE_NAMES: Record<Language, string> = { en: 'English', ru: 'Russian', uk: 'Ukrainian', pl: 'Polish', de: 'German' };

export type CommandKind = 'press' | 'choose' | 'ambiguous' | 'set' | 'change' | 'switch' | 'dialog' | 'action' | 'compound';
export const COMMAND_KINDS: readonly CommandKind[] = ['press', 'choose', 'ambiguous', 'set', 'change', 'switch', 'dialog', 'action', 'compound'];

/**
 * One thing a person might say, in the five languages, with the screen it is said on and what it must do. `expect` lists the
 * checked actions in order: `activate:next`, `choose:color=gold`, `set:size=70`, `up:size`, `toggle:gift-wrap=on`, `open:confirmation`,
 * `custom:start_over`, `undo` or, for a sentence two controls fit, `ambiguous:color|ribbon`.
 */
export interface PhraseSpec {
  id: string; kind: CommandKind; scene: SceneId;
  /** Values the screen starts with, over the controls' own initial ones. */
  values?: Record<string, number | boolean | string>;
  /** The control under the pointer, and the one last changed. */
  hover?: string; recent?: string;
  /** Calls run before the sentence, so there is something to undo. */
  setup?: RawCall[];
  text: Record<Language, string>;
  expect: string[];
}

export const PHRASE_SPECS: readonly PhraseSpec[] = [
  { id: 'continue', kind: 'press', scene: 'design', expect: ['activate:next'], text: { en: "Let's continue.", ru: 'Давай продолжим.', uk: 'Давай продовжимо.', pl: 'Kontynuujmy.', de: 'Lass uns weitermachen.' } },
  { id: 'go-back', kind: 'press', scene: 'review', expect: ['activate:back'], text: { en: 'Go back.', ru: 'Вернись назад.', uk: 'Повернися назад.', pl: 'Wróć.', de: 'Geh zurück.' } },
  { id: 'place-order', kind: 'press', scene: 'review', expect: ['activate:order'], text: { en: 'Place the order.', ru: 'Оформи заказ.', uk: 'Оформи замовлення.', pl: 'Złóż zamówienie.', de: 'Gib die Bestellung auf.' } },
  { id: 'color-blue', kind: 'choose', scene: 'design', expect: ['choose:color=blue'], text: { en: 'Make it blue.', ru: 'Сделай синий.', uk: 'Зроби синій.', pl: 'Zrób niebieski.', de: 'Mach es blau.' } },
  { id: 'color-green', kind: 'choose', scene: 'design', expect: ['choose:color=green'], text: { en: "I'd like the green one.", ru: 'Хочу зелёный.', uk: 'Хочу зелений.', pl: 'Chcę zielony.', de: 'Ich möchte das grüne.' } },
  { id: 'ribbon-none', kind: 'choose', scene: 'design', expect: ['choose:ribbon=none'], text: { en: 'No ribbon, please.', ru: 'Без ленты, пожалуйста.', uk: 'Без стрічки, будь ласка.', pl: 'Bez wstążki, proszę.', de: 'Kein Band, bitte.' } },
  { id: 'gold-either', kind: 'ambiguous', scene: 'design', expect: ['ambiguous:color|ribbon'], text: { en: 'Make it gold.', ru: 'Сделай золотой.', uk: 'Зроби золотий.', pl: 'Zrób złoty.', de: 'Mach es golden.' } },
  { id: 'size-70', kind: 'set', scene: 'design', expect: ['set:size=70'], text: { en: 'Set the size to 70 percent.', ru: 'Установи размер на 70 процентов.', uk: 'Встанови розмір на 70 відсотків.', pl: 'Ustaw rozmiar na 70 procent.', de: 'Stell die Größe auf 70 Prozent.' } },
  { id: 'glow-20', kind: 'set', scene: 'design', expect: ['set:glow=20'], text: { en: 'Set the glow to 20.', ru: 'Свечение на 20.', uk: 'Світіння на 20.', pl: 'Blask na 20.', de: 'Leuchten auf 20.' } },
  { id: 'quantity-3', kind: 'set', scene: 'review', expect: ['set:quantity=3'], text: { en: 'Three of them, please.', ru: 'Три штуки, пожалуйста.', uk: 'Три штуки, будь ласка.', pl: 'Trzy sztuki, proszę.', de: 'Drei Stück, bitte.' } },
  { id: 'size-max', kind: 'set', scene: 'design', expect: ['set:size=100'], text: { en: 'Size to the maximum.', ru: 'Размер на максимум.', uk: 'Розмір на максимум.', pl: 'Rozmiar na maksimum.', de: 'Größe auf Maximum.' } },
  { id: 'bigger', kind: 'change', scene: 'design', recent: 'size', expect: ['up:size'], text: { en: 'Make it a little bigger.', ru: 'Сделай чуть больше.', uk: 'Зроби трохи більше.', pl: 'Zrób trochę większe.', de: 'Mach es ein bisschen größer.' } },
  { id: 'glow-brighter', kind: 'change', scene: 'design', expect: ['up:glow'], text: { en: 'Make the glow a lot brighter.', ru: 'Сделай свечение намного ярче.', uk: 'Зроби світіння набагато яскравішим.', pl: 'Zrób blask dużo jaśniejszy.', de: 'Mach das Leuchten viel heller.' } },
  { id: 'this-smaller', kind: 'change', scene: 'design', hover: 'size', expect: ['down:size'], text: { en: 'Make this one smaller.', ru: 'Сделай это поменьше.', uk: 'Зроби це меншим.', pl: 'Zrób to mniejsze.', de: 'Mach das hier kleiner.' } },
  { id: 'wrap-on', kind: 'switch', scene: 'design', expect: ['toggle:gift-wrap=on'], text: { en: 'Turn on the gift wrap.', ru: 'Включи подарочную упаковку.', uk: 'Увімкни подарункове пакування.', pl: 'Włącz papier prezentowy.', de: 'Schalte das Geschenkpapier ein.' } },
  { id: 'wrap-off', kind: 'switch', scene: 'design', values: { 'gift-wrap': true }, expect: ['toggle:gift-wrap=off'], text: { en: 'Turn off the gift wrap.', ru: 'Выключи подарочную упаковку.', uk: 'Вимкни подарункове пакування.', pl: 'Wyłącz papier prezentowy.', de: 'Schalte das Geschenkpapier aus.' } },
  { id: 'card-on', kind: 'switch', scene: 'review', expect: ['toggle:gift-card=on'], text: { en: 'Add a gift card.', ru: 'Добавь открытку.', uk: 'Додай листівку.', pl: 'Dodaj kartkę.', de: 'Füge eine Karte hinzu.' } },
  { id: 'show-confirmation', kind: 'dialog', scene: 'review', expect: ['open:confirmation'], text: { en: 'Show the order confirmation.', ru: 'Покажи подтверждение заказа.', uk: 'Покажи підтвердження замовлення.', pl: 'Pokaż potwierdzenie zamówienia.', de: 'Zeig die Bestellbestätigung.' } },
  { id: 'close-confirmation', kind: 'dialog', scene: 'review', values: { confirmation: true }, expect: ['close:confirmation'], text: { en: 'Close the confirmation.', ru: 'Закрой подтверждение.', uk: 'Закрий підтвердження.', pl: 'Zamknij potwierdzenie.', de: 'Schließ die Bestätigung.' } },
  { id: 'undo', kind: 'action', scene: 'design', setup: [{ name: 'set_value', args: { control: 'size', value: 70 } }], expect: ['undo'], text: { en: 'Undo that.', ru: 'Отмени это.', uk: 'Скасуй це.', pl: 'Cofnij to.', de: 'Mach das rückgängig.' } },
  { id: 'start-over', kind: 'action', scene: 'review', expect: ['custom:start_over'], text: { en: 'Start over.', ru: 'Начни сначала.', uk: 'Почни спочатку.', pl: 'Zacznij od nowa.', de: 'Fang von vorn an.' } },
  { id: 'gold-and-next', kind: 'compound', scene: 'design', expect: ['choose:color=gold', 'activate:next'], text: { en: 'Change the color to gold and go to the next step.', ru: 'Поменяй цвет на золотой и перейди к следующему шагу.', uk: 'Зміни колір на золотий і перейди до наступного кроку.', pl: 'Zmień kolor na złoty i przejdź do następnego kroku.', de: 'Ändere die Farbe auf Gold und geh zum nächsten Schritt.' } },
  { id: 'wrap-and-glow', kind: 'compound', scene: 'design', expect: ['toggle:gift-wrap=on', 'set:glow=80'], text: { en: 'Turn on the gift wrap and set the glow to 80 percent.', ru: 'Включи упаковку и поставь свечение на 80 процентов.', uk: 'Увімкни пакування і постав світіння на 80 відсотків.', pl: 'Włącz papier prezentowy i ustaw blask na 80 procent.', de: 'Schalte das Geschenkpapier ein und stell das Leuchten auf 80 Prozent.' } },
  { id: 'two-with-card', kind: 'compound', scene: 'review', expect: ['set:quantity=2', 'toggle:gift-card=on'], text: { en: 'Two of them, with a gift card.', ru: 'Две штуки, с открыткой.', uk: 'Дві штуки, з листівкою.', pl: 'Dwie sztuki, z kartką.', de: 'Zwei Stück, mit einer Karte.' } },
];

export interface Phrase extends Omit<PhraseSpec, 'text'> { language: Language; text: string; key: string }

/** The replay set: every spec said in every language, 24 phrases in each of the five. */
export const PHRASES: readonly Phrase[] = LANGUAGES.flatMap(language => PHRASE_SPECS.map(({ text, ...spec }) => ({ ...spec, language, text: text[language], key: `${language}:${spec.id}` })));
