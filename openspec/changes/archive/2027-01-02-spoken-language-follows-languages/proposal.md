## Why

Voice Assistant's Spoken language listed all five languages even when Languages had only two chosen, so a person could pick a language whose speech pack is never loaded. The request for this list approved the plan; it holds no open choice.

## What Changes

- A library choice may declare `optionsFrom`, naming a several-of sibling: it then offers only the values chosen there, plus its options the sibling does not declare, and a value the sibling no longer holds reads as the choice's default.
- The App card offers that narrowed list at once, and a Languages change that drops the chosen Spoken language saves Detect automatically with it.
- A running app's settings read gives the same fallback, and Voice Assistant reads a Spoken language that is off as Detect automatically.
- Voice Assistant's Spoken language declares `optionsFrom: 'languages'`.

## Capabilities

### Modified Capabilities

- `app-library-parameters`: a choice can offer only what a several-of sibling chose.
- `voice-assistant`: Spoken language offers the chosen languages.

## Impact

The runtime's component settings contract, the control panel's App card and settings route, and Voice Assistant's settings declaration and reading.
