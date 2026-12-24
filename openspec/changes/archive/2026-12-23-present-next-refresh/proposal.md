## Why

With hand tracking on and Sync render with tracking off, the host blocks inside `Present(1, 0)` and shows each finished page picture one display refresh after the call returns. In a PC capture the call blocked 15.9 ms and the picture showed 16.6 ms later, and page paints waited behind the blocked main thread.

## What Changes

- A host launch option `--present-next-refresh=on`, off by default, makes the swap chain waitable for a hand input shown on a display, even with Sync render with tracking off.
- With it, the main loop sleeps on the swap chain's frame-latency handle and on CEF's own request for work, and never inside Present. It presents as soon as a new page paint is copied and a slot is free, and no later than the next slot.
- Page frames stay on the browser's own timer with Sync off; Sync on keeps its pacing. The copy-to-vblank readings of the hand timeline stay correct in both modes.
- The panel's run call accepts `presentNextRefresh` and `syncRender` for one run, so a check can start the app with each setting without changing saved settings.
- A new PC check `present` runs the app with the option off, then on, in one run, and prints both with a verdict.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: the present option.
- `control-panel`: per-run host launch options.
- `pc-checks`: the `present` check.

## Impact

Host main loop, presenter and CEF settings (only with the option), the panel's run call, the PC checks script and its documentation. Nothing changes with the option off. The default is a later change, decided from the PC log.
