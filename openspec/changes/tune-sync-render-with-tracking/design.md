## Context

`framegov::Governor` in the desktop host samples each hand tracker every 200 ms over a one-second window. Busy inference (at least half the time) below 45 Hz for a second is pressure. Under pressure it tries the next lower page limit on the fixed 60, 45, 30, 20 fps ladder and keeps it when tracking moves above 45 Hz, gains 3 Hz or gets 20% steadier. Nothing stops that walk while tracking stays under 45 Hz, so a tracker that tops out near 40 Hz ends at 20 fps.

The panel already switches the governor live through the host's standard input (`--governor-control=stdin`, bytes `0` and `1`) and reads the applied state from the host's `@status` lines.

## Goals / Non-Goals

**Goals:** Let a person set how low the page rate may go and how fast tracking must be before the governor gives up frames, save both with the Desktop Run settings, and change them during a desktop run to compare in the same scene.

**Non-goals:** Change how a cut is judged worth keeping, how often higher rates are retried, or the performance badge thresholds. Offer the governor on Browser or Headset runs, which have no host frame limiter.

## Decisions

- **Two settings, one tuning pair.** `Tuning { floorFps, targetHz }` replaces the fixed 20 fps bottom and the 45 Hz green line. Both range from 20 to 60 in steps of 5 in the panel; the host clamps any value to that range. Defaults are 30 fps and 45 Hz: the target keeps today's line, and the floor stops one rung above today's 20 fps bottom, which was the complaint.
- **The ladder keeps its rungs above the floor, then the floor.** A floor of 45 gives 60, 45; a floor of 40 gives 60, 45, 40; a floor of 60 leaves only 60, so the governor never cuts. Keeping the existing rungs keeps the existing trial timing and comparisons.
- **A tuning change restarts the governor**, exactly like switching it on: full rate, fresh timing, no carried history. Old measurements were taken against the old target and ladder.
- **Config keys mirror the switch.** `frameGovernorMinFps` and `frameGovernorTargetHz` are read from the config's top level, then its `plugins.desktop` block, which wins. Only numbers count; anything else keeps the default. Values are bounded before rounding so that a huge number cannot overflow.
- **Live channel extends the existing pipe.** The panel writes `t<floor>,<target>\n`. The host buffers the pipe, applies `0`, `1` and complete `t` lines, skips other bytes and drops an unterminated line longer than 32 bytes. A host that takes the command reports `frameGovernorMinFps` and `frameGovernorTargetHz` beside `frameGovernor`; the panel greys the sliders during a run whose host does not report them, so an older host never sees a `t` line, whose digits it would read as `0` or `1`.
- **Confirmation is the same as for the switch.** The panel waits for a status line with the requested pair at 60 fps, then shows it; a pending, refused or timed-out change leaves the slider at the applied value and nothing is saved.
- **The sliders' definitions live in one panel module**, `ui/frame-governor-tuning.js`, read by the Render model, Run value storage, the packaging adapter and the live route, so their keys, ranges and defaults agree.

## Risks / Trade-offs

- The default floor of 30 fps gives up the 20 fps rung that helped trackers on the weakest machines. A person can set the floor to 20 to get it back.
- A high floor with a slow tracker leaves tracking slower than the target; that is the choice the floor expresses.
- A slider change during a run resets the governor to 60 fps, so the effect of a new value shows only after a few seconds of measurement.

## Validation

The host tests drive the governor with simulated trackers: the default stops at 30 fps, floors of 45 and 40 stop there, a lower target leaves a 31 Hz tracker alone and a higher one cuts a 50 Hz tracker, unchanged tuning changes nothing, and out-of-range values clamp. Config tests read both places and reject strings and fractions. A status test checks the new keys. Browser tests check the renamed switch, the Upscale options, Default and the missing label; panel tests check saving, packaging and the live route.
