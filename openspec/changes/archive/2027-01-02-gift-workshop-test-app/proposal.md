# Proposal

## Why

Voice Assistant's test app is a two-screen form that shows little of what the UI Kit and voice can do together. A six-step Gift Workshop built only from UI Kit controls shows them working as one app, and exercises fields, the keyboard, choices, a dialog and a completion by voice and by press.

## What Changes

- The test app is replaced by the Gift Workshop: Gift, Customize, Card, Delivery, Review and Done, with a step bar, Back and Continue, live gift, card and shipping label drawn in code, and a simulated order.
- Every control and step is declared to Voice Assistant with names in English, Russian, Ukrainian, Polish and German; the phrase list and replay (150 phrases) and the spoken check move to the new steps.
- UI Kit: StepBar accepts `lockAtEnd` in its React props, a Switch above its title says only On or Off, and an empty Label no longer keeps a 1 m plane. With its title above, a control shows only its value (Gold, 5 of 10, 2 gifts), and a focused Accent text field keeps its dark blue well with a ring, as the approved preview drew it.

## Capabilities

### Modified Capabilities

- `voice-assistant`: the test app, its replay size and the spoken check.
- `ui-kit-themes`: the small fixes found while building the workshop.

## Impact

`embedded/projects/core/voice-assistant` (test app, phrase list, tests, recorded speech clips) and `packages/runtime/src/ui` (Switch, Label, StepBar props).
