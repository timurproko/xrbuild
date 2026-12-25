# Proposal

## Why

The AI settings sat in an AI tab of the Runtime card, beside the shared Run settings that Run presets save and apply. They belong to the app itself: they are kept beside the app on this PC and no Run preset holds them, so placing them among preset values misleads.

## What Changes

- The AI tab moves from the Runtime card to the App card, after the app's own sections and library settings, with the same controls, saving and Refreshing behavior.
- The Runtime card's tabs no longer include AI on any platform.
- Run presets keep holding only Run values: saving a preset, applying one or resetting the Run values leaves the app's AI settings as they are. A test now proves it.

## Capabilities

### Modified Capabilities

- `control-panel`: The Runtime card's tabs and the App card's sections.

## Impact

`packages/control-panel/ui/features/settings/sections/ai.tsx`, `app.tsx` and `index.ts`, and the browser tests that list the Runtime or App card sections.
