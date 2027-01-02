import { SPEECH_LANGUAGES, SPEECH_LANGUAGE_NAMES, type RawCall, type SpeechLanguage } from '../types.ts';
import type { SceneId } from './spec.ts';

export type Language = SpeechLanguage;
export const LANGUAGES = SPEECH_LANGUAGES;
export const LANGUAGE_NAMES = SPEECH_LANGUAGE_NAMES;

export type CommandKind = 'press' | 'choose' | 'ambiguous' | 'set' | 'change' | 'switch' | 'text' | 'action' | 'compound';
export const COMMAND_KINDS: readonly CommandKind[] = ['press', 'choose', 'ambiguous', 'set', 'change', 'switch', 'text', 'action', 'compound'];

/**
 * One thing a person might say, in the five languages, with the step it is said on and what it must do. `expect` lists the
 * checked actions in order: `activate:continue`, `choose:color=gold`, `set:size=7`, `up:size`, `toggle:decoration=on`, `open:city`,
 * `fill:from`, `custom:start_over`, `undo` or, for a sentence two controls fit, `ambiguous:color|ribbon`.
 */
export interface PhraseSpec {
  id: string; kind: CommandKind; scene: SceneId;
  /** Values the step starts with, over the controls' own initial ones. */
  values?: Record<string, number | boolean | string>;
  /** The control under the pointer, and the one last changed. */
  hover?: string; recent?: string;
  /** Calls run before the sentence, so there is something to undo. */
  setup?: RawCall[];
  text: Record<Language, string>;
  expect: string[];
}

export const PHRASE_SPECS: readonly PhraseSpec[] = [
  { id: 'continue', kind: 'press', scene: 'gift', expect: ['activate:continue'], text: { en: "Let's continue.", ru: 'Давай продолжим.', uk: 'Давай продовжимо.', pl: 'Kontynuujmy.', de: 'Lass uns weitermachen.' } },
  { id: 'go-back', kind: 'press', scene: 'card', expect: ['activate:back'], text: { en: 'Go back.', ru: 'Вернись назад.', uk: 'Повернися назад.', pl: 'Wróć.', de: 'Geh zurück.' } },
  { id: 'back-to-gift', kind: 'press', scene: 'review', expect: ['activate:steps-gift'], text: { en: 'Go back to the gift.', ru: 'Вернись к подарку.', uk: 'Повернись до подарунка.', pl: 'Wróć do prezentu.', de: 'Geh zurück zum Geschenk.' } },
  { id: 'edit-card', kind: 'press', scene: 'review', expect: ['activate:edit-card'], text: { en: 'Edit the card.', ru: 'Измени открытку.', uk: 'Зміни листівку.', pl: 'Zmień kartkę.', de: 'Ändere die Karte.' } },
  { id: 'confirm-order', kind: 'press', scene: 'review', expect: ['activate:confirm-order'], text: { en: 'Confirm the order.', ru: 'Подтверди заказ.', uk: 'Підтверди замовлення.', pl: 'Potwierdź zamówienie.', de: 'Bestätige die Bestellung.' } },
  { id: 'place-order', kind: 'press', scene: 'review-dialog', expect: ['activate:order-place-order'], text: { en: 'Place the order.', ru: 'Оформи заказ.', uk: 'Оформи замовлення.', pl: 'Złóż zamówienie.', de: 'Gib die Bestellung auf.' } },
  { id: 'start-again', kind: 'press', scene: 'done', expect: ['activate:start-again'], text: { en: 'Start again.', ru: 'Начать заново.', uk: 'Почати знову.', pl: 'Jeszcze raz.', de: 'Noch einmal.' } },
  { id: 'teddy-bear', kind: 'choose', scene: 'gift', expect: ['choose:gift=bear'], text: { en: "I'd like the teddy bear.", ru: 'Хочу плюшевого мишку.', uk: 'Хочу ведмедика.', pl: 'Chcę misia.', de: 'Ich möchte den Teddybär.' } },
  { id: 'color-blue', kind: 'choose', scene: 'customize', expect: ['choose:color=blue'], text: { en: 'Make it blue.', ru: 'Сделай синий.', uk: 'Зроби синій.', pl: 'Zrób niebieski.', de: 'Mach es blau.' } },
  { id: 'color-green', kind: 'choose', scene: 'customize', expect: ['choose:color=green'], text: { en: "I'd like the green one.", ru: 'Хочу зелёный.', uk: 'Хочу зелений.', pl: 'Chcę zielony.', de: 'Ich möchte das grüne.' } },
  { id: 'ribbon-none', kind: 'choose', scene: 'customize', expect: ['choose:ribbon=none'], text: { en: 'No ribbon, please.', ru: 'Без ленты, пожалуйста.', uk: 'Без стрічки, будь ласка.', pl: 'Bez wstążki, proszę.', de: 'Kein Band, bitte.' } },
  { id: 'bag', kind: 'choose', scene: 'customize', expect: ['choose:packaging=bag'], text: { en: 'Put it in a bag.', ru: 'Положи в пакет.', uk: 'Поклади в пакет.', pl: 'Włóż to do torby.', de: 'Pack es in eine Tüte.' } },
  { id: 'style-festive', kind: 'choose', scene: 'card', expect: ['choose:card-style=festive'], text: { en: 'Use the festive style.', ru: 'Выбери праздничный стиль.', uk: 'Вибери святковий стиль.', pl: 'Wybierz świąteczny styl.', de: 'Nimm den festlichen Stil.' } },
  { id: 'gold-either', kind: 'ambiguous', scene: 'customize', expect: ['ambiguous:color|ribbon'], text: { en: 'Make it gold.', ru: 'Сделай золотой.', uk: 'Зроби золотий.', pl: 'Zrób złoty.', de: 'Mach es golden.' } },
  { id: 'size-7', kind: 'set', scene: 'customize', expect: ['set:size=7'], text: { en: 'Set the size to 7.', ru: 'Установи размер на 7.', uk: 'Встанови розмір на 7.', pl: 'Ustaw rozmiar na 7.', de: 'Stell die Größe auf 7.' } },
  { id: 'size-max', kind: 'set', scene: 'customize', expect: ['set:size=10'], text: { en: 'Size to the maximum.', ru: 'Размер на максимум.', uk: 'Розмір на максимум.', pl: 'Rozmiar na maksimum.', de: 'Größe auf Maximum.' } },
  { id: 'quantity-3', kind: 'set', scene: 'review', expect: ['set:quantity=3'], text: { en: 'Three of them, please.', ru: 'Три штуки, пожалуйста.', uk: 'Три штуки, будь ласка.', pl: 'Trzy sztuki, proszę.', de: 'Drei Stück, bitte.' } },
  { id: 'bigger', kind: 'change', scene: 'customize', recent: 'size', expect: ['up:size'], text: { en: 'Make it a little bigger.', ru: 'Сделай чуть больше.', uk: 'Зроби трохи більше.', pl: 'Zrób trochę większe.', de: 'Mach es ein bisschen größer.' } },
  { id: 'this-smaller', kind: 'change', scene: 'customize', hover: 'size', expect: ['down:size'], text: { en: 'Make this one smaller.', ru: 'Сделай это поменьше.', uk: 'Зроби це меншим.', pl: 'Zrób to mniejsze.', de: 'Mach das hier kleiner.' } },
  { id: 'decoration-off', kind: 'switch', scene: 'customize', expect: ['toggle:decoration=off'], text: { en: 'Turn off the decoration.', ru: 'Выключи украшения.', uk: 'Вимкни прикраси.', pl: 'Wyłącz ozdoby.', de: 'Schalte die Dekoration aus.' } },
  { id: 'decoration-on', kind: 'switch', scene: 'customize', values: { decoration: false }, expect: ['toggle:decoration=on'], text: { en: 'Add the decoration.', ru: 'Добавь украшения.', uk: 'Додай прикраси.', pl: 'Dodaj ozdoby.', de: 'Füge die Dekoration hinzu.' } },
  { id: 'open-message', kind: 'text', scene: 'card', expect: ['open:message'], text: { en: 'Open the message field.', ru: 'Открой поле сообщения.', uk: 'Відкрий поле повідомлення.', pl: 'Otwórz pole wiadomości.', de: 'Öffne das Nachrichtenfeld.' } },
  { id: 'open-city', kind: 'text', scene: 'delivery', expect: ['open:city'], text: { en: 'Open the city field.', ru: 'Открой поле города.', uk: 'Відкрий поле міста.', pl: 'Otwórz pole miasto.', de: 'Öffne das Stadtfeld.' } },
  { id: 'my-name', kind: 'text', scene: 'card', expect: ['fill:from'], text: { en: 'My name is Timur.', ru: 'Меня зовут Тимур.', uk: 'Мене звати Тимур.', pl: 'Mam na imię Timur.', de: 'Ich heiße Timur.' } },
  { id: 'undo', kind: 'action', scene: 'customize', setup: [{ name: 'set_value', args: { control: 'size', value: 7 } }], expect: ['undo'], text: { en: 'Undo that.', ru: 'Отмени это.', uk: 'Скасуй це.', pl: 'Cofnij to.', de: 'Mach das rückgängig.' } },
  { id: 'start-over', kind: 'action', scene: 'review', expect: ['custom:start_over'], text: { en: 'Start over.', ru: 'Начни сначала.', uk: 'Почни спочатку.', pl: 'Zacznij od nowa.', de: 'Fang von vorn an.' } },
  { id: 'teddy-and-continue', kind: 'compound', scene: 'gift', expect: ['choose:gift=bear', 'activate:continue'], text: { en: 'Teddy bear and continue.', ru: 'Мишку и дальше.', uk: 'Ведмедика і далі.', pl: 'Misia i dalej.', de: 'Den Teddybär und weiter.' } },
  { id: 'gold-and-next', kind: 'compound', scene: 'customize', expect: ['choose:color=gold', 'activate:continue'], text: { en: 'Change the color to gold and go to the next step.', ru: 'Поменяй цвет на золотой и перейди к следующему шагу.', uk: 'Зміни колір на золотий і перейди до наступного кроку.', pl: 'Zmień kolor na złoty i przejdź do następnego kroku.', de: 'Ändere die Farbe auf Gold und geh zum nächsten Schritt.' } },
  { id: 'bag-and-decoration', kind: 'compound', scene: 'customize', expect: ['choose:packaging=bag', 'toggle:decoration=off'], text: { en: 'Put it in a bag and turn off the decoration.', ru: 'Положи в пакет и выключи украшения.', uk: 'Поклади в пакет і вимкни прикраси.', pl: 'Włóż to do torby i wyłącz ozdoby.', de: 'Pack es in eine Tüte und schalte die Dekoration aus.' } },
  { id: 'two-and-confirm', kind: 'compound', scene: 'review', expect: ['set:quantity=2', 'activate:confirm-order'], text: { en: 'Two of them, and confirm the order.', ru: 'Две штуки и подтверди заказ.', uk: 'Дві штуки і підтверди замовлення.', pl: 'Dwie sztuki i potwierdź zamówienie.', de: 'Zwei Stück und bestätige die Bestellung.' } },
];

/**
 * Phrases written after the model prompt was tuned and never used for tuning it: the same intents in other words, so their
 * accuracy says how the model does on sentences nobody fitted the prompt to. They are scored apart from the replay set.
 */
export const UNSEEN_SPECS: readonly PhraseSpec[] = [
  { id: 'next-step', kind: 'press', scene: 'customize', expect: ['activate:continue'], text: { en: 'Go to the next step.', ru: 'Перейди к следующему шагу.', uk: 'Перейди до наступного кроку.', pl: 'Przejdź do następnego kroku.', de: 'Gehe zum nächsten Schritt.' } },
  { id: 'step-back', kind: 'press', scene: 'card', expect: ['activate:back'], text: { en: 'Take me back.', ru: 'Верни меня назад.', uk: 'Поверни мене назад.', pl: 'Przejdź wstecz.', de: 'Bring mich zurück.' } },
  { id: 'order-now', kind: 'press', scene: 'review', expect: ['activate:confirm-order'], text: { en: 'Order it now.', ru: 'Закажи сейчас.', uk: 'Замов зараз.', pl: 'Zamów teraz.', de: 'Bestell es jetzt.' } },
  { id: 'cancel-order', kind: 'press', scene: 'review-dialog', expect: ['activate:order-cancel'], text: { en: 'Cancel.', ru: 'Нет, не надо.', uk: 'Ні, не треба.', pl: 'Anuluj.', de: 'Abbrechen.' } },
  { id: 'color-red', kind: 'choose', scene: 'customize', values: { color: 'blue' }, expect: ['choose:color=red'], text: { en: 'Switch the color to red.', ru: 'Поменяй цвет на красный.', uk: 'Зміни колір на червоний.', pl: 'Zmień kolor na czerwony.', de: 'Wechsle die Farbe auf rot.' } },
  { id: 'ribbon-silk', kind: 'choose', scene: 'customize', values: { ribbon: 'none' }, expect: ['choose:ribbon=silk'], text: { en: 'Use the silk ribbon.', ru: 'Используй шёлковую ленту.', uk: 'Використай шовкову стрічку.', pl: 'Użyj jedwabnej wstążki.', de: 'Nimm das Seidenband.' } },
  { id: 'wrap-paper', kind: 'choose', scene: 'customize', expect: ['choose:packaging=paper'], text: { en: 'Wrap it in paper.', ru: 'Заверни в бумагу.', uk: 'Загорни в папір.', pl: 'Zawiń w papier.', de: 'Pack es in Papier.' } },
  { id: 'size-3', kind: 'set', scene: 'customize', expect: ['set:size=3'], text: { en: 'Size 3, please.', ru: 'Размер 3, пожалуйста.', uk: 'Розмір 3, будь ласка.', pl: 'Rozmiar 3, proszę.', de: 'Größe 3, bitte.' } },
  { id: 'size-smaller', kind: 'change', scene: 'customize', expect: ['down:size'], text: { en: 'Make the size smaller.', ru: 'Сделай размер меньше.', uk: 'Зроби розмір меншим.', pl: 'Zrób rozmiar mniejszy.', de: 'Mach die Größe kleiner.' } },
  { id: 'decoration-remove', kind: 'switch', scene: 'customize', expect: ['toggle:decoration=off'], text: { en: 'Remove the decoration.', ru: 'Убери украшения.', uk: 'Прибери прикраси.', pl: 'Usuń ozdoby.', de: 'Entferne die Dekoration.' } },
  { id: 'the-city-is', kind: 'text', scene: 'delivery', expect: ['fill:city'], text: { en: 'The city is Warsaw.', ru: 'Город Варшава.', uk: 'Місто Варшава.', pl: 'Miasto Warszawa.', de: 'Die Stadt ist Warschau.' } },
  { id: 'reset-all', kind: 'action', scene: 'review', expect: ['custom:start_over'], text: { en: 'Reset everything.', ru: 'Сбрось всё.', uk: 'Скинь усе.', pl: 'Zresetuj wszystko.', de: 'Setze alles zurück.' } },
];

export interface Phrase extends Omit<PhraseSpec, 'text'> { language: Language; text: string; key: string }

/** The replay set: every spec said in every language, 30 phrases in each of the five. */
export const PHRASES: readonly Phrase[] = LANGUAGES.flatMap(language => PHRASE_SPECS.map(({ text, ...spec }) => ({ ...spec, language, text: text[language], key: `${language}:${spec.id}` })));
export const UNSEEN_PHRASES: readonly Phrase[] = LANGUAGES.flatMap(language => UNSEEN_SPECS.map(({ text, ...spec }) => ({ ...spec, language, text: text[language], key: `${language}:${spec.id}` })));
