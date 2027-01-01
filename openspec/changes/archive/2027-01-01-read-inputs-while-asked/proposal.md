## Why

Headset Hands and Controllers read the page only after each answer was saved. The wearer answers in the page on the PC,
so by then they have usually put the controller down: a run read a right controller that was only tracked, and no dot on
a control, right after the answers On target, Sharp and Picked up. Its results still said Controllers only and Both
matched the ticks, because they flagged an input only when its tick was off, so the run read as a pass. Live Pointer and
Input took its readings in the same order. Each reading also held the run for up to a few seconds after the answer.

## What Changes

- Headset Hands and Controllers and Live Pointer and Input read the page from the moment each question shows until its
  answer, and keep what it showed at any time then: each input count, each hand's and controller's best state, the
  controller models and model load states, whether a dot was on a control, and the dot's distances. Nothing is held or
  measured after an answer, so the numbered Measuring step after each answer is gone.
- Hands and Controllers compares each answer with its question's readings. An answer saying a hand, a controller or a
  dot on a control was seen that the readings never showed is marked WRONG and fails the run. A ticked input never seen
  across its step, no hand with Hands on or no active controller with Controllers on, no longer reads as matching the
  ticks and fails the run too. An answer whose reading is missing is unconfirmed, which leaves the run incomplete.
- The page's controller diagnostic reads the controller whose ray meets a control, else the first with a ray, so a dot
  answer is judged by the controller the wearer points with, not the first the page lists. Hand rays are read the same
  way.
- The dot's look question gets its own reading.
- The report keeps each question's window beside the reading at the answer; older reports, without it, read as before.

## Capabilities

### Modified Capabilities

- `pc-checks`: when Headset Hands and Controllers and Live Pointer and Input read the page, and how Hands and Controllers
  judges the ticks and each answer.

## Impact

`tools/pc-checks` (observations, live, summaries, substeps, engine) and their tests, the shareable report's reading in
`packages/control-panel/src/debug-test-readings.ts`, the runtime's controller diagnostic, the Debug Tests dialog's copy for
the removed measuring text, and `docs/pc-checks.md`. The questions and their answers do not
change. A Hands and Controllers run has fewer numbered steps.
