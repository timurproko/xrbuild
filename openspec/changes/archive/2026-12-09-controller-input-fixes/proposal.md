## Why

Two reviews of the controller input (PR 163) left follow-ups. A held thumbstick throws a Slider or Dial to the end of
its range after one late frame, because the auto-repeat fires `dt / interval` steps at once. A diagonal thumbstick
steps twice as fast under the default mapping, and up-left or down-right press step-up and step-down together, which
cancel. A release and a re-press between two reads count as one press, so a very fast double press gives one click.
The spec also lacks the rule that a page which turns controllers off has them neither read nor drawn.

## What Changes

- Thumbstick auto-repeat fires at most one step per frame, however long the frame was.
- Thumbstick direction presses use only the dominant axis, so a diagonal presses one direction.
- A `selectend` followed by a `selectstart` (or `squeezeend` then `squeezestart`) between two reads counts as a release
  and a new press, so a fast double press gives two clicks.
- The `controller-input` spec gains scenarios for these three rules and for pages that declare
  `xrInputs.controllers` false (behaviour and test already exist).

## Capabilities

### New Capabilities

### Modified Capabilities

- `controller-input`: scenarios for repeat after a long frame, diagonal thumbstick, fast double press and pages
  without controllers.

## Impact

`packages/runtime/src/controller-actions.ts`, `packages/runtime/src/webxr.ts` and their tests in
`packages/runtime/test/`. No public API change. `packages/control-panel` is not touched.
