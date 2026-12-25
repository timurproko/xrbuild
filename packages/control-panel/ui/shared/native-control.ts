// The hook a form control uses to report its own edits. Native `input` and `change` events, not React's `onChange`: a
// value set from outside and then announced (a test, a paste) must reach the editor as a person's edit does, and
// React's change filter drops it.
import { useEffect, useRef, type RefObject } from 'react';

/** What a control reports of itself: its text, its number and the browser's verdict on them. */
export interface ControlReading { text: string; number: number; checked: boolean; valid: boolean; message: string }

export const readControl = (control: HTMLInputElement): ControlReading => ({ text: control.value, number: control.valueAsNumber, checked: control.checked, valid: control.validity.valid, message: control.validationMessage });

/** `enter` is listened to only when given: Enter in a number finishes the edit. Keep the functions stable; a new one rebinds the listeners. */
export interface ControlHandlers {
  input?(reading: ControlReading): void;
  change?(reading: ControlReading): void;
  enter?(reading: ControlReading): void;
}

/** `read` says what the control reports; a slider reports through the number it mirrors. */
export function useNativeControl({ input, change, enter }: ControlHandlers, read: (control: HTMLInputElement) => ControlReading = readControl): RefObject<HTMLInputElement | null> {
  const control = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const element = control.current;
    if (!element) return;
    const onInput = () => input?.(read(element)), onChange = () => change?.(read(element));
    const onKeydown = (event: KeyboardEvent) => { if (event.key === 'Enter') { event.preventDefault(); enter?.(read(element)); } };
    element.addEventListener('input', onInput); element.addEventListener('change', onChange);
    if (enter) element.addEventListener('keydown', onKeydown);
    return () => { element.removeEventListener('input', onInput); element.removeEventListener('change', onChange); element.removeEventListener('keydown', onKeydown); };
  }, [input, change, enter, read]);
  return control;
}
