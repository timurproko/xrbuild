# Proposal

## Why

The Render tab obscures inherited settings and can show a quality preset the displayed values no longer match. The lower Run tab duplicates the preset selector and truncates its summary, while saved Run presets restore only part of the settings needed to reproduce a run.

## What Changes

- Show verified Ambient Occlusion, Anti-aliasing and Render scale values as ordinary selections, including values inherited from a preset. Leave unknown values unselected instead of guessing.
- Show a named Quality preset only when the effective settings match it; otherwise show a non-actionable Custom state. Selecting a preset applies all three values together.
- Keep inherited values separate from overrides, preserve live-only edits, and offer a single Reset rendering action to follow the app again.
- Check other equivalent panel picker labels for consistency without changing unrelated controls.
- Put all Run preset management in the top Run card, and show a read-only table with complete Run values in the lower Settings card.
- Save and restore Run, Mouse, Hands, Debug, Render and UI Kit settings together without carrying App-tab values across apps. Preserve values absent from older presets.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Show effective rendering settings and complete Quality presets; show a full Run summary and capture the supported settings in workspace Run presets without touching App settings.

## Impact

Render and Run settings UI, app manifest and run-state projection, runtime defaults reporting, delivery projection, the workspace Run presets store and menu, focused regression tests, and panel settings documentation.
