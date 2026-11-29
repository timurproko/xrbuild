# Design

## Package shape

`@app/runtime` is a workspace package with built and source entries:

```text
@app/runtime            core SDK: host bridge, frame loop, input, browser emulation
@app/runtime/react      mountApp, useRuntime, useFrame
@app/runtime/ui         UI kit (three.js widgets)
@app/runtime/ui/react   UI kit React controls
```

Cross-package relative imports between the current packages become internal imports of one package, so the runtime can be vendored as one folder. External dependencies stay `three`, `react`, `@react-three/fiber` and the icon library.

## Names

The runtime has no build-tool marker in package names, export names, globals, storage keys, log prefixes or comments. The host bridge global the runtime looks for gets a neutral name; the host provides both names during a transition.

## Migration

- Core keeps the old package names as thin re-exports marked deprecated, consumed only by core code until it is moved over.
- `app.json` replaces the project file; discovery reads either, writes only `app.json` after migration, and never rewrites without an explicit request.
- A migration action rewrites an app's imports, Vite config and project file and shows the diff in the job log before writing.

## Out of scope

Exporting the app (step 3) and the payload manifest (step 1).
