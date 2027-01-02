## Why

The Recorder now answers a take's readback as a frame table, but the WebXR Hands recording test still reads the older preview frames. On a good take it stops the whole test as failed before any Quest step runs. The request to fix this before the next Quest session approves this change.

## What Changes

- The WebXR Hands recording and Recorder photo and Hands tests read takes through one shared reader of the Recorder's frame table, whole or in parts.
- The WebXR Hands test logs a take's frames and the share of valid joints in the hands it saw. Missing readbacks stay Incomplete; broken tables are Failed.
- The Run launch's preview output gets one declared type, so a compiler run over a subset of files agrees with `pnpm check:types`.

## Capabilities

### Modified Capabilities

- `pc-checks`: the Hands recording readings come from the take's frame table instead of preview samples.

## Impact

Debug Tests' two Hands readbacks and one type annotation in the Run launch. The tests' names, steps and times, the Recorder and the viewer are unchanged.
