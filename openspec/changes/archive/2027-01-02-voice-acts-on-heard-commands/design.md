## Context

Voice Assistant reads a sentence with fixed phrases first and asks the commands model only when they do not understand it.
While a text field had focus, every sentence except a few field phrases was appended to it. The registry knew no windows,
so a Cancel said in the order window reached the app's undo, and a control behind the window could still be driven. A step
bar's actions were named by step names only, and a number control's limits were checked without saying them.

## Goals / Non-Goals

**Goals:**

- Every fault is fixed by a rule declared on a UI Kit control (window, dismiss, guarded, step number, why it is turned
  off), not by a Gift Workshop special case.
- In a field, a sentence acts only when all of it is a command; anything else stays text, so no text is lost.
- One function leaves a field: the UI Kit TextField's blur. Voice Done and the commands call it; a press outside a field
  can call the same function.

**Non-Goals:**

- Leaving a field by pressing outside it, which another change builds on the same function.
- How short words are heard and which language they are heard in, which belongs to the speech model's own work.
- Moving a slider to its largest or smallest value, field kinds and words said before a field's value, which come next.

## Decisions

- **Strict reading in a field.** `readDictation` tries, in order: "write X" (writes X even when X is a command), undo,
  delete the last word or sentence, the field phrases, then the fixed phrases in strict mode. Strict mode needs a named
  control, reads the whole sentence, and allows no word it does not know, except one beside a value it asks about.
- **Next means the next field, then the step's submit button.** "Дальше" in the last field of a step presses the visible
  button declared as submit (Continue), so the same word always moves forward.
- **A window is the first shown control's `window` id.** `Registry.openWindow` returns the shown controls with that id;
  rules and the validator use only those while it is open.
- **Guarded is checked by origin.** The validator refuses a guarded control or action only when the commands model
  proposed it, with "Say "Place order" to do that".
- **Refusals stay by length.** A refused result stays 4.5 seconds, plus time for longer sentences, up to 9 seconds.

## Risks / Trade-offs

- Strict mode can leave a real command as text when the sentence holds an unknown word. That is the safe side: undo is
  one step, and a lost sentence is not.
- The recorded tests fix one language per clip, because short Russian and Ukrainian sentences are still told apart
  wrongly; the accuracy test measures that.
