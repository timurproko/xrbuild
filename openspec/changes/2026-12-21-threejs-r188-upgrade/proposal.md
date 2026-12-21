## Why

three.js r188 keeps each object's previous matrix per camera in `VelocityNode`, so the second eye of a stereo app gets its own motion vectors. That removes a local patch the Temporal upscaler work needs. The core workspace, its templates and embedded apps still pin three 0.187.0.

## What Changes

- Pin `three` at 0.188.0 in the runtime peer and dev pins, the SDK, React, UI Kit, the template app, embedded launcher, UI Kit, hello-cube and hand-tracking sample, plus both lockfiles.
- Keep `@types/three` at 0.187.0: 0.188.0 types are not published yet.
- Rebuild advances an app's old exact three pins (0.170.0 and 0.187.0) to the runtime's three pin and never moves `@types/three` past its published version.
- Update the app-components note for the r188 pins.

## Impact

- Visible: none intended. Apps keep WebGLRenderer and the same look; any difference found in CI or review is named in the pull request.
- Known risk: `postprocessing` 6.39.6, used by the runtime, declares a peer range below 0.188.0, so the install reports an unmet peer. The browser rendering tests decide whether that matters.
