## Context

Debug Tests runs each PC and headset check from one catalog in `tools/pc-checks/engine.mjs`: a check's steps come from
`parts.mjs`, its runner from `RUNNERS`, its step count from `STEP_COUNTS`, its dots from `substeps.mjs`, and its
Prerequisites from `preparationFor` and `prerequisitesFor`. `durations.mjs` lists each test's expected time and
declared waits and the tests still over five minutes, with the split that brings each under.

## Goals / Non-Goals

**Goals:**

- Every test listed over the limit leaves the list through the split it names, in the listed order.
- A split test runs exactly the steps it names with the family's runner, substeps, Prerequisites and readings, so no
  runner is copied.
- A test that keeps its id keeps its saved results; no other test changes number.

**Non-Goals:**

- Changing what a step measures or how its results read.
- Changing bench:hands, which lives in the workspace: a sweep of chosen variants, which a test per setting needs to fit
  in five minutes, needs a new bench:hands option there.

## Decisions

- **Splits are data.** `splits.mjs` maps each split test to its family, the family steps it runs and what the list
  shows. `withSplits` replaces a family's catalog entry with its tests, numbering every entry first so that later tests
  keep their numbers. The family keeps its id for its first test, so its history stays with it; the others get new
  numbers and the Debug Tests list places them beside the family.
- **One family, one runner.** Runners still loop over every family step and ask `begin` for each. For All steps,
  `begin` now answers only for the steps the test runs (`runsStep`), so a runner needs no change beyond reading its
  steps from the test rather than a fixed id. Step counts, substeps, Prerequisites, the wear limit and the panel's
  per-check rules resolve the family with `familyOf`.
- **Sleeping headset.** The off-head wait with the app open ends a minute after adb reads the Quest asleep, so the app
  has been open on a sleeping Quest for that minute, and waits at most 3 minutes, so its waits add up to five minutes.
  An unattended run reads no power, as before Play, and waits the 3 minutes. A split into Cable and the sleep would
  still declare six minutes of waits, so it was not chosen.
- **Kept recording.** Turn wait and Tracker tuning replay the newest Camera recording the test archive keeps. It is a
  Prerequisites row with a state, ready when a Camera recording result still holds its recording folder, and the panel
  hands that folder to the check at Play in `prepared.recording`, as it hands over a test copy. The Turn wait tests then
  record nothing, so each is its two replays: about five minutes with the graphics card's cooling.
- **Ask before closing.** The camera tests read the panel's run before they close anything; with an app running they
  ask one Yes or No question naming it, and No ends the test before anything is closed. Yes closes it through the
  panel's guarded stop, which stops only the run the question named. An unattended run closes it, as before.

## Risks / Trade-offs

- [A kept recording from an older build replays with the current tracker] → The log names the recording it replayed,
  and Camera recording makes a new one in 40 s.
- [Tracker tuning's sweep tests still take about 35 minutes each] → They stay in the over-limit list with the
  bench:hands option they need.
- [A Turn wait test's expected time is the five minutes itself] → Its two replays each wait for the graphics card to
  cool first; a hot card can take a run past the limit, which the log's run times show.
- [Declared waits count the principal waits of each step, as before] → A run whose readings all come late can take
  longer; the expected times are measured or estimated from the last runs.
