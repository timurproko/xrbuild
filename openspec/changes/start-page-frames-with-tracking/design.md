## Context

The host paces the page only through `SetWindowlessFrameRate`, and its main loop presents once per display refresh. Chromium's frame timer and the tracker's passes are unsynchronised.

## Decisions

- **External begin frames at launch.** `external_begin_frame_enabled` is fixed when the browser is created, so pacing exists only if the switch is on then and the swap chain is waitable. Otherwise the legacy timer runs.
- **Clock first, follow when starved.** Following every pass regressed fitting regimes (the frame collides with the next pass because of browser frame latency), so the host follows only after a second of busy tracking below target, as a trial with a no-gain revert (3 Hz in 3 seconds), a backoff of 6 seconds doubling to 60, and a probe back to the clock at 58 Hz or more for 5 seconds.
- **The clock ignores display slots.** A 30 Hz display halved a slot-driven page; the loop wakes from a waitable, a tracker event or a timer and the pacer keeps its own schedule. The host requests 1 ms timer resolution.
- **Gate before the device.** Host-driven frames and the waitable swap chain are chosen before the device is created, from the switch, a selected hand input and not an icon render. Otherwise the swap chain, loop and browser timer are as before.
- **Inputs one by one.** The pacer keeps each input's passes and judges them as the governor does; the slowest starved input is followed.
- **Limits stay.** Frames are no closer than the page limit and a frame is issued at the Render target if no pass arrives. The governor holds new cuts while the pacer is trying to follow.
- **Pacer in its own header** (`frame_pacer.h`), tested by simulation.

## Risks / Trade-offs

- A 3 to 6 percent page loss with the switch on and nothing starved.
- Frame and pass can still interleave on a real page; the tracker would have to wait for the frame, which is out of scope.

## Validation

Host tests simulate a starved tracker, a green one, a non-busy one, no tracker, coarse wakes, the switch off, the render limit, a stopping tracker and the probe. A proxy tracker and a WebGL page measure page and tracking rates with the switch off and on.
