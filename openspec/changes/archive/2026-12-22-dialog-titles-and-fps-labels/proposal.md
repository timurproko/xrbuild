## Why

Three small panel texts read unevenly. Render's Adaptive FPS row labelled its first two steppers Tracking target, fps and Render target, fps; in a narrower Runtime card both labels broke onto a second line, and the render limit, the first thing a person sets, sat second. While a package builds, its dialog was titled Building package (4/4), while the other progress dialogs use one word before their step count, such as Starting (3/4) and Updating (2/6).

## What Changes

- Label the Adaptive FPS steppers Render, fps and Tracking, fps; Rate step, fps keeps its label.
- Show them in the order Render, fps, then Tracking, fps, then Rate step, fps.
- Keep each stepper's key, range, default, tooltip, saving, packaging and live run behavior unchanged.
- Title a running package build Building, followed by its step of four, such as Building (4/4).
- Keep the build's step count, the subtitle naming the current activity, and the titles of a finished, failed or queued build unchanged.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: Render's Adaptive FPS steppers read Render, fps; Tracking, fps; and Rate step, fps, in that order, and a running package build's dialog title reads Building with its step of four.

## Impact

One shared list of steppers changes, so Render, the Design gallery sample and the packaged config key order follow it. Saved Run values, presets, packages and the host's live control line keep the same keys and format. Only the running title of the package build dialog changes; source export, package setup and publication keep their own titles.
