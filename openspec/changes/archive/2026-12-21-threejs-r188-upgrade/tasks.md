# Tasks

## 1. Pin three.js r188 across the core workspace

- [x] 1.1 Bump `three` in the runtime, SDK, React, UI Kit, template, embedded projects and the hand-tracking sample; keep `@types/three` at 0.187.0.
- [x] 1.2 Regenerate the root and embedded lockfiles with frozen-lockfile installs in CI.
- [x] 1.3 Make Rebuild advance legacy three pins to the runtime pin, and keep `@types/three` at its published version; cover it in core-copies tests.
- [x] 1.4 Update the app-components note for r188.
- [x] 1.5 Run CI and the WebGL rendering browser tests; fix only what the update breaks.
