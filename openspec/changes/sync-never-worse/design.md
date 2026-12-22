## Context

The governor measures each input's tracking over a one-second window and keeps a cut that passes a comparison. The pacer follows tracking passes after a starved second. Neither compares the result with what the clock alone gives, so both can leave tracking below Sync off.

## Goals / Non-Goals

**Goals:** Sync on gives tracking fps at least equal to Sync off, and a Tracking value of 60 can be reached.

**Non-goals:** The hand tracker's own camera reading and inference work, which live outside this repository.

## Decisions

- **Reached at 58 fps.** Green is the lower of the Tracking value and 58 fps, in the governor and the pacer, because a tracker beside a drawing page cannot reach 60.
- **Baseline per input.** The governor measures tracking over a 3 s window at level 0 with no trial, no following and a settled page. The first cut needs a baseline. A cut ends in a keep only if its 3 s window stays within 1 fps of the baseline and passes the existing comparison.
- **Cut trials are 1 s of settling plus a 3 s window.** The pacer reports whether a cut trial runs and starts no following during it. The pacer holds cuts only during its first following window or a clock probe.
- **Following is guarded.** It starts after 1.5 s of starvation, 3 s of clock reading and the governor's first chance. It is kept if it gains 3 fps over the clock or reaches the Tracking value (58 fps at most), and never below the baseline minus 1 fps. A kept mode returns to the clock for a 3.5 s probe every 15 s: one judged window plus time for the governor to read its baseline.
- **A frame starts at hand publication.** The pacer sets the start when the hand frame is published. If none follows the timing event within 8 ms, it starts then.
