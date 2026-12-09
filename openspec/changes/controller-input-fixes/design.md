## Context

`ControllerActions.update` turns each controller frame into actions. `buttonRepeat` subtracts `dt` from the time left
until the next step and loops while it is not positive, so a 5 s frame fires 39 steps. `buttonsDown` tests each
thumbstick direction on its own axis against the press threshold, so (0.7, 0.7) presses up and right; the default
mapping binds both to `step-up`. `XrControllers` records `select*` / `squeeze*` events between reads: `started` and
`taps` are reset per read, and a tap is counted only when an end follows a start within the same read interval.

## Goals / Non-Goals

**Goals:** bounded stepping after a hitch, one direction per stick position, no lost presses in a fast double press,
and the spec stating the existing `xrInputs.controllers` gate.

**Non-Goals:** changing thresholds, repeat timing, the mapping format, the hand-ray pointer work in progress
elsewhere, or anything in `packages/control-panel`.

## Decisions

- **Repeat: at most one step per frame.** When the time left reaches zero, step once and set the next delay to
  `max(next + INTERVAL, small positive)`, i.e. never carry more than one interval of debt. Normal 60-90 Hz frames are
  far shorter than the 0.12 s interval, so the visible rate is unchanged; only hitches lose steps. Clamping `dt`
  would also work but leaves a magic number in the frame path.
- **Diagonal: dominant axis only.** Compare `|x|` and `|y|`; only the larger axis may press its directions (ties go to
  the y axis, the step axis of the default mapping). Hysteresis stays per direction: a held direction keeps its
  release threshold while its axis stays dominant. Switching dominance releases the old direction and presses the new
  one through the normal edge path.
- **Double press: an end of an earlier press is reported.** `XrControllers` records, per button, that a press held
  at the last read ended since (`released`), next to the existing `taps`. `ControllerActions.update` then orders one
  frame's edges as: release of the held press if it ended, the complete taps, then the press held now. So held,
  `selectend`, `selectstart`, read gives up then down (two clicks over the two presses), and a start-end-start between
  reads no longer drops the middle tap. Squeeze works the same way. Thumbstick directions have no events and keep
  the plain was/is edges.

## Risks / Trade-offs

- [A hitch drops steps the user may have expected] → preferable to jumping to the end of the range; the stick keeps
  stepping on the next frames.
- [A near-perfect diagonal flips between axes] → hysteresis on the held direction keeps it stable.
- [The hand-ray pointer work edits nearby runtime files] → edits stay inside the named functions to keep merges small.
