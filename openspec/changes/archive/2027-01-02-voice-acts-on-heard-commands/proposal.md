## Why

In the Gift Workshop, several commands were heard word for word and still did nothing: "Количество 10" on the Review step,
"Отменить" in the order window and "Шаг номер три". While a text field took dictation, "Дальше" and "Удали слово" were
written into it, naming another control was written too, and the field could not be left by voice. The request that
reported these faults approved this plan; it holds no choice the request left open.

## What Changes

- A control can be declared as part of a window. While the window is shown, voice drives only its controls; a no or cancel
  word presses the window's dismiss control, and a control outside it is refused with "... is behind the open window".
- A control or action can be declared guarded: it runs when its own words are said and never on a commands model guess.
- A step bar's steps answer to their number ("step three"), and a step that cannot open says why.
- A number control out of range says its limit ("Quantity goes up to 99"); one named with no number asks for one; a choice
  named with no option asks which. The Gift Workshop's Quantity goes up to 99.
- While a field takes dictation, a sentence that is only a command acts: done, next (the next field, or the step's submit
  button in the last one), back, undo, delete the last word or sentence, clear, or another control with its value. A
  sentence that only contains such words stays text.
- The pill's writing hint names Done and Next in the spoken language, and a refused command stays up long enough to read.

## Capabilities

### Modified Capabilities

- `voice-assistant`: windows, guarded controls, step numbers, limits and commands while a field takes dictation.
- `app-components`: the voice pill's writing hint and how long a refusal stays.

## Impact

`embedded/projects/core/voice-assistant`: the fixed phrases, field phrases, a new dictation reader, the validator, the
assistant, the registry, the UI Kit adapters and React hooks, the pill model, the Gift Workshop and their tests, with new
recorded clips.
