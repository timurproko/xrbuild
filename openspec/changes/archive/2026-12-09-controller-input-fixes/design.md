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

- **Repeat: at most one step per frame.** When the time left reaches zero, step once and add one interval; if that is
  still not positive (a long frame), the next step comes one interval later. Normal 60-90 Hz frames are
  far shorter than the 0.12 s interval, so the visible rate is unchanged; only hitches lose steps. Clamping `dt`
  would also work but leaves a magic number in the frame path.
- **Diagonal: dominant axis only.** Compare `|x|` and `|y|`; only the larger axis may press its directions (ties go to
  the y axis, the step axis of the default mapping). Hysteresis stays per direction, and an axis with a direction held
  stays dominant until the other axis leads it by `THUMBSTICK.AXIS_MARGIN` (0.2). Switching dominance releases the old direction and presses the new
  one through the normal edge path.
- **Double press: an end then a start of a held press is reported.** `XrControllers` records, per button, that a
  press held at the last read ended and a new one started since (`repressed`), next to the existing `taps`; it is only
  set when the start follows, so a lagging gamepad state on a plain release cannot fake a second press.
  `ControllerActions.update` turns a held-and-still-pressed input with `repressed` into a release edge and a new press.
  Trigger and squeeze work the same way. Thumbstick directions have no events and keep the plain was/is edges.

## Risks / Trade-offs

- [A hitch drops steps the user may have expected] → preferable to jumping to the end of the range; the stick keeps
  stepping on the next frames.
- [A near-perfect diagonal flips between axes] → hysteresis on the held direction keeps it stable.
- [The hand-ray pointer work edits nearby runtime files] → edits stay inside the named functions to keep merges small.
