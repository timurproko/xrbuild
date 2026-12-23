## Why

Ascendis gets a Scene detail App setting (High, Medium, Low) that cuts the GPU work its own scene draws. Whether a lower level speeds up hand tracking has to be measured on the PC with the 3D display and cameras, with every level in one session of the standard script and one log to send back.

## What Changes

- Add the `scene` check, menu number 8, to the PC checks script: it runs the app (Ascendis by default) at Scene detail High, Medium and Low for 40 s each while the person moves a hand, switching the level for that run only through the panel's runtime settings route.
- The log gives, per level, page fps, hand tracking fps, hand delay from camera to display as the `delay` check measures it, the GPU load of the busiest engine and the page's frame time, then a verdict naming how much Medium and Low sped hands up against High.
- An app without a Scene detail App setting ends the check with a message saying so, before anything starts.
- `docs/pc-checks.md` lists the check.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pc-checks`: a seventh check compares Scene detail High, Medium and Low in one session.

## Impact

`tools/pc-checks/pc-checks.mjs` and its tests, and `docs/pc-checks.md`. No saved setting changes and no app, panel or host code changes: the check uses the panel's existing route for temporary App setting changes during a run. It needs an app of the person's own that declares `sceneDetail`.
