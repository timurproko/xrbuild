# Proposal

## Why

A selected provider may need a calibration file that already belongs to the physical target machine, rather than a file distributed by the author. Current configuration admission and the final leak scan reject that intended absolute path, so plugins need an explicit, narrowly scoped setting contract without weakening author-path protection.

## What Changes

- Add an optional `targetMachinePath: true` annotation to a plugin's text runtime setting declaration; existing generic Settings remains its only editor.
- Resolve permission from the selected provider's owning plugin metadata and admit only that provider's declared direct setting value in frozen `config.json`.
- Preserve the exact accepted value through staging and Desktop packaging, while keeping all other absolute configuration paths refused.
- Refuse protected author roots, including the workspace, repository, user profile and build output, using existing author-root normalization and checks.
- Report every carried absolute target-machine path with its provider, setting and value as an external target requirement; do not read or bundle that file.
- Keep relative/empty settings unchanged, preserve all other leak checks, and add real staging/packaging regressions. No Hands controls, preset storage, styles or dialogs change.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: Selected provider settings can explicitly carry protected-root-checked target-machine paths at exact configuration locations, with build reporting and unchanged package integrity/leak gates elsewhere.

## Impact

- Plugin setting metadata validation in `packages/control-panel/src/plugin-manager.ts` and provider-owner resolution used by packaging.
- Configuration admission, staging, delivery reporting and final config scanning in the control-panel delivery pipeline.
- Desktop package preservation and regression tests; existing control-panel and desktop-package suites remain required integration coverage.
- Public plugin/delivery documentation. No private plugin code, native behavior, dependencies, UI or preset schema changes.
