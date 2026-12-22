## Context

Render draws the Adaptive FPS steppers from one shared list (`GOVERNOR_TUNING`), in the list's order, each labelled with its name and unit as `Render, fps`. The list also feeds saving, packaging and the live run route, which read each stepper by its key.

The package build dialog draws its running title through the shared progress-title formatter, which adds the pipeline stage as a step of four after the title text.

## Goals / Non-Goals

**Goals:** Shorter stepper labels that fit on one line where the old ones wrapped, with the render limit first; a running package build titled Building, like Starting and Updating.

**Non-goals:** Change any stepper key, range, default, tooltip, saved value, package field or the host's live control line `t<render>,<tracking>,<step>`; change the build's step count, subtitle, log, or the finished, failed, queued, source export or package setup titles.

## Decisions

- Rename the two labels in the shared list and move the render stepper first. Every view that draws the steppers follows the list, so no view needs its own change.
- Keep the host-side names (render target, tracking target) in the governor's documentation, where they name the behavior rather than the label.
- Change the running build title text and the dialog's initial title to Building. The formatter keeps adding the step count.

## Risks / Trade-offs

- The packaged config now writes `frameGovernorMinFps` before `frameGovernorTargetHz`. Readers look keys up by name, so the order does not change what a host reads.
- No saved value or route reads the build dialog title.

## Validation

Capture Render's Adaptive FPS row at a 1000 px window, where the old labels wrapped, before and after. The Sync render steppers browser test checks the three labels, their order and that each fits on one line at that width.

Capture the package build dialog in its archive stage before and after. The package progress browser test checks Building (1/4), Building (2/4) and Building (4/4) through a build.
