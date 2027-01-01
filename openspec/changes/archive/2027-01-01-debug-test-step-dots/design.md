## Context

The panel learns a running test's state from `CheckIO` calls: `part` sets the step, `instruction` the text and `answer`
the question. The page refetches the whole run on every change and can merge quick changes, so a position the dialog
shows must be kept on the server in `CheckRun`, as the step and preparation are. Each test's questions are asked from
its own module, often from tables (`LIVE_STEPS`, the input variants and their Controller Styles, `MODE_LANES`).

## Decisions

- `tools/pc-checks/substeps.mjs` holds each test's substep list per step, built from the tables the runner loops over,
  with the step's options (such as the platform) where they decide it. An entry matches the question or instruction
  text the runner gives; an entry the run may skip is marked so.
- The engine wraps the run's `CheckIO` once in `executeCheck`: on a new step it takes the step's list, and on each
  question or instruction it finds the entry and reports `{count, current}` through a new optional `substeps` call
  before passing the text on, so the panel saves both in one change. The control panel keeps it in `CheckRun.substeps`.
- The position only moves forward, to the first matching entry at or after the current one; an entry passed over is
  filled. After a relaunch the position may move back to where the relaunch starts again, so only the substeps it
  repeats turn back.
- A step whose count is known only once it starts, the Quest connection test's Wi-Fi step, lists its setup question as a
  leading optional entry. The list is fixed at the first substep reached, so the setup dot shows only when it is asked.
- Recovery questions come from the panel itself, not from `answer`, so they leave the position as it was.
- The dialog shows the dots only for two or more substeps. The step count and Running move under the title. Next and
  Stop test take the `lg` button size the answers use; the header wraps so the buttons drop under the title when the
  dialog is too narrow for both.
- `StepDots` is a new design-system composite with its own Design page: a row of dots with done, current and
  upcoming states and an accessible name such as Part 2 of 4.

## Risks

- A runner whose question text changes without its list stops moving the dots. The substep test runs each test's real
  sequence with stand-in answers and fails on an unlisted question, a passed-over entry not marked as skippable, or a
  step that ends before its last required entry.
