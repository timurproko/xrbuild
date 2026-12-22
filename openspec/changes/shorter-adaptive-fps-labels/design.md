## Context

Render draws the Adaptive FPS steppers from one shared list (`GOVERNOR_TUNING`), in the list's order, each labelled with its name and unit as `Render, fps`. The list also feeds saving, packaging and the live run route, which read each stepper by its key.

## Goals / Non-Goals

**Goals:** Shorter labels that fit on one line where the old ones wrapped, and the render limit first.

**Non-goals:** Change any key, range, default, tooltip, saved value, package field or the host's live control line `t<render>,<tracking>,<step>`.

## Decisions

- Rename the two labels in the shared list and move the render stepper first. Every view that draws the steppers follows the list, so no view needs its own change.
- Keep the host-side names (render target, tracking target) in the governor's documentation, where they name the behavior rather than the label.

## Risks / Trade-offs

- The packaged config now writes `frameGovernorMinFps` before `frameGovernorTargetHz`. Readers look keys up by name, so the order does not change what a host reads.

## Validation

Capture Render's Adaptive FPS row at a 1000 px window, where the old labels wrapped, before and after. The Sync render steppers browser test checks the three labels, their order and that each fits on one line at that width.
