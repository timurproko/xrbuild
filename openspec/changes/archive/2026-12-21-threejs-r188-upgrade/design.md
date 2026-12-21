## Decisions

- Pin exactly, as r187 did: `three` 0.188.0 everywhere the core pins it.
- `@types/three` stays 0.187.0 until 0.188.0 is published on npm; `npm view @types/three@0.188.0` currently returns 404.
- Rebuild's alignment targets `three` at the runtime pin and `@types/three` at its own constant (0.187.0), so an app never receives an unpublished types version.
- The `postprocessing` peer warning is accepted for this change only if the WebGL browser tests pass; a newer `postprocessing` that declares r188 replaces it.
