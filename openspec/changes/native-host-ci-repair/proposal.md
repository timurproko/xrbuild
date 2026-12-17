## Why

The nightly/dispatched CI job "Host build and tests" fails on main, so native code has no CI build at all, and the
managed host no longer compiles with MSVC 14.44. Two independent breaks cause this:

1. `native/host/src/delivered_observer.h` holds the delivered-input observer script as one raw string literal. Since
   #194 grew it to about 18.5 KB it exceeds MSVC's 16 380-byte limit for a single literal (error C2026), so the host
   build fails. CI never noticed because the host build step comes after the failing tests below and is skipped.
2. #143 removed the host plugin catalog's legacy `xrb_*.dll` scan, but `native/provider-session` still builds its
   ABI test input as `xrb_session_test.dll`. The provider worker therefore never finds the selected binary and fails
   with "Selected input binary identity changed", which breaks eight `hand-provider-worker` / supervisor tests.

Both must be fixed for the job to go green: fixing only (2) lets the job reach the host build, which then fails on (1).

## What Changes

- Split the observer script into adjacent raw string literals, each below the MSVC limit. The concatenated script
  and its behaviour are byte-for-byte unchanged.
- Build the provider-session test input as `app_session_test.dll`, and use that name in `ci.yml`, the hand-provider
  docs and `hands-live-page.test.ts`. No test is weakened, skipped or deleted; the catalog rule stays `app_*` only.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: the neutral-binary-names requirement gains a scenario stating that core test-built plugin
  fixtures follow the same `app_*.dll` naming as shipped core plugins.

## Impact

- `native/host/src/delivered_observer.h` (literal layout only).
- `native/provider-session/CMakeLists.txt`, `.github/workflows/ci.yml`, `docs/hand-provider-sessions.md`,
  `packages/control-panel/test/hands-live-page.test.ts`.
- No product behaviour, ABI, package content or prerequisite pin changes.
