## Context

`framegov::Governor` in the desktop host samples each hand tracker every 200 ms over a one-second window. Busy inference (at least half the time) below 45 Hz for a second is pressure. Under pressure it tries the next lower page limit on the fixed 60, 45, 30, 20 fps ladder and keeps it when tracking moves above 45 Hz, gains 3 Hz or gets 20% steadier. Nothing stops that walk while tracking stays under 45 Hz, so a tracker that tops out near 40 Hz ends at 20 fps.

The panel already switches the governor live through the host's standard input (`--governor-control=stdin`, bytes `0` and `1`) and reads the applied state from the host's `@status` lines.

## Goals / Non-Goals

**Goals:** Let a person set how low the page rate may go, how fast tracking must be before the governor gives up frames and how big each cut is, save them with the Desktop Run settings, and change them during a desktop run to compare in the same scene.

**Non-goals:** Change how a cut is judged worth keeping, how often higher rates are retried, or the performance badge thresholds. Offer the governor on Browser or Headset runs, which have no host frame limiter.

## Decisions

- **Three settings, one tuning.** `Tuning { floorFps, targetHz, stepFps }` replaces the fixed 20 fps bottom, the 45 Hz green line and the fixed ladder. Render calls them Render target, Tracking target and Rate step. The floor and target range from 20 to 60 and the step from 5 to 15, all in steps of 5 in the panel; the host clamps any value to its range. Defaults are 30 fps, 45 Hz and 15 fps: the target keeps today's line, the step keeps today's rungs, and the floor stops one rung above today's 20 fps bottom, which was the complaint.
- **The ladder runs from 60 fps down by the step while above the floor, then the floor.** The default step gives 60, 45, 30 and the floor; a step of 5 with a floor of 45 gives 60, 55, 50, 45; a floor of 40 with the default step gives 60, 45, 40; a floor of 60 leaves only 60, so the governor never cuts. The default reproduces the existing rungs, so the existing trial timing and comparisons hold. A smaller step adds rungs, so each cut gives up fewer frames and reaching the floor takes more trials.
- **A tuning change restarts the governor**, exactly like switching it on: full rate, fresh timing, no carried history. Old measurements were taken against the old target and ladder.
- **Config keys mirror the switch.** `frameGovernorMinFps`, `frameGovernorTargetHz` and `frameGovernorStepFps` are read from the config's top level, then its `plugins.desktop` block, which wins. Only numbers count; anything else keeps the default. Values are bounded before rounding so that a huge number cannot overflow.
- **Live channel extends the existing pipe.** The panel writes `t<floor>,<target>,<step>\n`. The host buffers the pipe, applies `0`, `1` and complete `t` lines, skips other bytes and drops an unterminated line longer than 32 bytes. A host that takes the command reports `frameGovernorMinFps`, `frameGovernorTargetHz` and `frameGovernorStepFps` beside `frameGovernor`; the panel greys the steppers during a run whose host does not report all three, so an older host never sees a `t` line, whose digits it would read as `0` or `1`.
- **Confirmation is the same as for the switch.** The panel waits for a status line with the requested values at 60 fps, then shows them; a pending, refused or timed-out change leaves the stepper at the applied value and nothing is saved.
- **Steppers, not sliders, in an Adaptive FPS section.** Render draws an Adaptive FPS section after its dropdowns: the Sync render with tracking switch, then Tracking target, fps; Render target, fps; and Rate step, fps as three steppers in one row. Steppers move by exactly 5 and show the number being sent.
- **The steppers' definitions live in one panel module**, `ui/shared/models/frame-governor-tuning.js`, read by the Render model, Run value storage, the packaging adapter and the live route, so their keys, ranges and defaults agree.
- **The host's reviewed source fingerprint is re-pinned.** The prerequisite producer pins a fingerprint of the native host sources; this change edits the governor, config reader, launch pipe and status report, and changes no prerequisite consumer, setup resource, dependency pin or build recipe.

## Risks / Trade-offs

- The default floor of 30 fps gives up the 20 fps rung that helped trackers on the weakest machines. A person can set the floor to 20 to get it back.
- A high floor with a slow tracker leaves tracking slower than the target; that is the choice the floor expresses.
- A rate step of 5 takes about three times as many trials to reach a low floor, so a slow tracker is slow for longer after each restart.
- A stepper change during a run resets the governor to 60 fps, so the effect of a new value shows only after a few seconds of measurement.

## Validation

The host tests drive the governor with simulated trackers: the default stops at 30 fps, floors of 45 and 40 stop there, a step of 5 walks 55, 50, 45 where the default goes straight to 45, a lower target leaves a 31 Hz tracker alone and a higher one cuts a 50 Hz tracker, unchanged tuning changes nothing, and out-of-range values clamp. Config tests read all three values in both places and reject strings and fractions. A status test checks the new keys. Browser tests check the renamed switch, the steppers and their live change, the Upscale options, Default and the missing label; panel tests check saving, packaging and the live route.
