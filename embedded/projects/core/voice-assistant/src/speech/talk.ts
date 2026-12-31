/** The key that does what the microphone button does: hold it in Push to talk, tap it to switch listening on or off in Continuous. */
export const TALK_KEY = 'KeyV';
/** The id of the controller action the app declares in `controllerActions`; a user binds a controller input to it. */
export const TALK_ACTION = 'push-to-talk';

/** A key pressed in a text field or an editable element belongs to the field. */
export function isTypingTarget(target: EventTarget | null): boolean {
  const element = target as HTMLElement | null;
  if (!element || typeof element.tagName !== 'string') return false;
  return element.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName);
}
