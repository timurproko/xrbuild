# Proposal

## Why

Background rebuilds default off only in a managed test run. A test file run with plain `node --test` (the documented focused check) follows the person's saved setting, so a fixture panel can rebuild components behind the test and fail its own Rebuild, as XR2-1197 showed. About 290 test files start a panel and rely on the managed default.

## What Changes

- Any `node --test` process, managed or plain, defaults background rebuilds off. A plain run does not read the person's saved setting, since that file belongs to their own home, not the fixture.
- `XRB_BACKGROUND_REBUILD=on` still turns them on, so a test about the background rebuild turns it on itself.
- The rebuild-components test drops its own override, now covered by the shared default.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: background rebuilds are off in any node:test run by default.

## Impact

`packages/control-panel/src/background-rebuild.ts` (the default), its unit test, `packages/control-panel/test/rebuild-components.test.ts`, and `docs/development.md`.
