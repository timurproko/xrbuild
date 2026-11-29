# Proposal

## Why

App projects resolve the SDK, React bindings and UI kit through Vite aliases into the core checkout and fail without the core path variable. App code calls branded exports, and the project file carries the build tool's name. An app folder therefore cannot leave the build tool, and a source export would carry its name in every file.

## What Changes

- The SDK, React bindings and UI kit become one standalone package, `@app/runtime`, with neutral exports such as `mountApp`, `useRuntime` and `useFrame` and subpath entries for the UI kit.
- Core consumes the same package; the previous package names and exports stay as deprecated aliases inside core only and never appear in app templates.
- Apps describe themselves in a neutral `app.json`; the panel still reads the previous project file and offers a one-time migration.
- The app Vite config resolves the runtime as an ordinary dependency: no core path variable, no file-system allowance into the core checkout.
- The app template, embedded projects and workspace apps are migrated, and the panel migrates an older workspace app on explicit request.

## Capabilities

### New Capabilities

- `app-runtime`: the neutral runtime package, its public exports and how an app depends on it.

### Modified Capabilities

- None.

## Impact

`packages/sdk`, `packages/react`, `packages/ui-kit`, a new runtime package, `templates/app`, `embedded/projects/*/vite.config.js`, project discovery in `packages/control-panel`, the SDK documentation.
