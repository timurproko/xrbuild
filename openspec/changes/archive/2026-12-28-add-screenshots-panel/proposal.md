# Proposal

## Why

People cannot keep a picture of what a running app drew. A capture should work the same on Browser, Desktop, Station and Headset, stay in the workspace and be easy to review, with both eyes kept for stereo output.

## What Changes

- Add a Screenshots panel to the console drawer, listed under Panels, with a camera button in the run bar that follows the panel: hiding the panel hides the button.
- Capture Browser through the preview browser's debugging pipe, Desktop and Station through the native host's own presented page, and Headset through the Quest's capture service over adb.
- Keep captures in the workspace `screenshots` folder, which ignores itself in Git. Thumbnails show the left eye; the full-window preview has a Left eye and Right eye switch that is remembered.

## Capabilities

### Modified Capabilities

- `control-panel`: the Screenshots panel, its run bar camera and the capture routes.

## Impact

- Panel: `screenshots.ts`, `cdp-pipe.ts`, capture routes in `panel.ts`, `host-runner.ts`, `headset-adb.ts`, and the panel's own `screenshots` feature in the UI.
- Native host: a `c` stdin command that saves the presented page and answers `@screenshot`.
- Preview browser: Chromium and Edge open a debugging pipe, so the browser closes when the panel does; Firefox has no capture.
