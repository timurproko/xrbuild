## Why

How evenly a drawn hand steps while it moves (the share of uneven steps and the step error) could only be measured by replaying a camera recording through the hand benchmark. The hand timeline of a PC check records when the page drew, but not where it drew the hand, so a check on the PC with the cameras could not say whether a smoothing change helps there.

## What Changes

- The page sends, for each hand it draws while the hand timeline is on, the drawn wrist position with the draw's ID, the hand's ID, whether it was coasting, the draw start and the display target; and for each hand of a pose it admits, the tracker's wrist position at the pose's capture time.
- The native host accepts these two record kinds with a position in micrometres, refuses a position on any other kind, and writes the position as three extra fields of the record.
- The timeline holds 131,072 records per run and 65,536 page records per document, up from 65,536 and 32,768, so a 60-second capture with tracking at 60 fps keeps its timing records and the wrists.
- The panel parses and serves the new records; an export from an older host still parses.
- The `delay` and `sync` PC checks end the hand timeline summary with a `wrist steps` line: the uneven share, the step error and the lag of the drawn wrist against the tracker's, or why the export has none.
- `docs/debug.md` and `docs/pc-checks.md` describe the records and the line.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-display-timeline`: an opted-in timeline also records the drawn and the tracker's wrist position.
- `pc-checks`: the hand timeline summary gives the drawn wrist's steps.

## Impact

`native/host` (the timeline record, the renderer and browser page record checks, host tests), `packages/runtime` (the page's timeline records), `packages/control-panel` (the export parser), `tools/pc-checks` and their tests, and the two documents. A run without the hand timeline does no new work. The host and the app's runtime need **Rebuild** before a PC check records wrists.
