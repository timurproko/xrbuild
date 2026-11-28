# Proposal

## Why

A package is assembled from provider names and each plugin's root DLLs, so a hand provider's runtime libraries, models and configuration stay behind on the author's machine and the package only runs there through compiled-in fallback paths. Dependency information is split across four plugin file formats that core packaging mostly ignores, and every platform packager stages its own way. There is no single place that decides what an app needs, what may leave the workspace and what must never ship, which future targets (a source export, a headset app, a station package) all need.

## What Changes

- One build pipeline runs every app delivery in the same stages: resolve the app's closure, stage an allowlisted neutral tree, verify it, then hand it to a target that formats the output.
- The closure is the app's built output plus the runtime payload of every plugin the app resolves to. Nothing else can enter the staged tree.
- Plugins declare their runtime payload in one manifest format: files beside their binaries and files from their pinned dependencies, each copied to a declared relative place. Core reads only this format; the older runtime list and include files are read once as compatible inputs.
- Verify fails the build when a declared file is missing, when a staged file is not declared by the closure, or when staged text or binary content names the build tool or points into the author's machine.
- The existing desktop packager runs as the first target of the pipeline; platform packagers keep their contract and receive the verified tree.

## Capabilities

### New Capabilities

- `build-pipeline`: the shared resolve, stage, verify and target stages, the plugin payload manifest and the leak and completeness gates.

### Modified Capabilities

- None.

## Impact

`packages/control-panel/src/package-content.ts`, `package-staging.ts`, `packagers.ts`, `panel.ts` (package build), `packages/desktop-package/`, the payload manifests of embedded plugins and a migration note for workspace plugins in `docs/embedded-extensions.md`.
