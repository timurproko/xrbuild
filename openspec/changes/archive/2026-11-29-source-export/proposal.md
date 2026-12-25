# Proposal

## Why

An app cannot be handed to a client as source today: it depends on the core checkout and the panel to run. The client needs a zip that unpacks anywhere, starts with one script and contains only the app and its dependencies, with no trace of the build tool.

## What Changes

- A `source` pipeline target stages the app source, the vendored runtime package, the lockfile and the native runtime of the resolved plugins, and writes one zip.
- The zip root holds `start.cmd` and `start.sh`: they install pinned dependencies and run the app in a browser, or with the bundled native host when the app uses hands or a 3D display.
- The bundled host and plugin files are staged under neutral names; the host accepts both its current and its neutral plugin names.
- The project header's `{}` icon becomes a gear menu with Export and Open JSON; Export runs as a job and opens the output folder.
- Every export passes the pipeline's completeness and leak gates; a finding writes no zip.

## Capabilities

### New Capabilities

- `source-export`: the source target, the exported layout and its start scripts.

### Modified Capabilities

- `control-panel`: the project header gets a gear menu.

## Impact

A source target module in `packages/control-panel`, the project header in `ui/pages/app.js` and `ui/pages/index.html`, native host plugin discovery, the README section on packages.
