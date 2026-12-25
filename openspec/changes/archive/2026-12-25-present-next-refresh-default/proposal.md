## Why

Check 10 (`present`) on the PC with cameras, after the fix that presents fresh paints with `Present(0, 0)`, showed the next-refresh present cutting present to sync from 32.6 to 16.5 ms and sample to sync by 11.6 ms, with page fps unchanged at 60, tracking at 60 instead of 57 fps and repeated refreshes down from 224 to 5 of about 3000. Hand runs should get it without a launch option.

## What Changes

- The host presents at the next display refresh by default for a hand input shown on a display with Sync render with tracking off. `--present-next-refresh=off` keeps the blocking Present for one run.
- The host's start line names the path it took and why: the option off, Sync on, no hand input shown, or a swap chain that could not be made waitable.
- The panel's run call passes `--present-next-refresh=off` when `presentNextRefresh` is false, so check 10's option-off run still measures the blocking Present. A run that names neither keeps the host's default.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: the next-refresh present is the default.
- `control-panel`: `presentNextRefresh` false reaches the host as `--present-next-refresh=off`.

## Impact

The host's launch option parsing, its present path choice and start line, the panel's host launch arguments, the debug guide and the reviewed prerequisite producer pin. Runs with Sync on, without a hand input, the hidden diagnostic renderer and icon renders keep their paths. Packaged apps take the same default.
