# Proposal

## Why

The Render tab uses placeholder labels for inherited values and shows a quality preset even when the displayed settings no longer match it. Users need to see the actual settings and be able to apply a complete preset or return to the app's own settings.

## What Changes

- Show verified Ambient Occlusion, Anti-aliasing and Render scale values as ordinary selections, including values inherited from a preset. Leave unknown values unselected instead of guessing.
- Show a named Quality preset only when the effective settings match it; otherwise show a non-actionable Custom state. Selecting a preset applies all three values together.
- Keep inherited values separate from overrides, preserve live-only edits, and offer a single Reset rendering action to follow the app again.
- Check other equivalent panel picker labels for consistency without changing unrelated controls.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Show the effective rendering settings, apply complete Quality presets, and restore inheritance without saving placeholder values.

## Impact

Render picker UI, app manifest and run-state projection, runtime defaults reporting, delivery projection, focused regression tests, and panel rendering documentation.
