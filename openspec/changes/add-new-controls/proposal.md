# Proposal

## Why

The UI Kit has no way to pick a color, a card, a step or a small number, and voice marks a control by writing "Set by voice" in its status line, which the first release's test app hides, so nothing shows there.

## What Changes

- UI Kit: Swatches, OptionTiles, StepBar and Stepper controls, each with a React wrapper exported through `@app/ui-components`, all four themes and a showcase row; a title-above layout option (title above-left, value on the right).
- Voice highlight: the Control base draws a ring around any kit control for 1.5 seconds when Action feedback is on, replacing "Set by voice".
- Voice Assistant: VoiceSwatches and VoiceOptionTiles (choice controls with option aliases), VoiceStepper (number control: set, up, down) and VoiceStepBar (go-to-step actions).

## Capabilities

### Modified Capabilities

- `ui-kit-themes`: four controls, title-above layout, the highlight ring.
- `voice-assistant`: adapters for them and the ring as voice feedback.

## Impact

`packages/runtime/src/ui`, the UI Kit showcase, and the Voice Assistant adapters, validator and tests.
