# Proposal

## Why

Each platform packager stages files its own way, reads plugin folders directly and honours its own include format, so packages for different platforms differ in content and none of them is checked for completeness or leaks.

## What Changes

- The station packager and the headset launcher packager implement the target contract and receive only the verified staged tree.
- A target can request the staged source tree in addition to the built tree; the headset target uses it to embed the app as source in its package.
- Platform packagers stop reading plugin folders and private include files; their content comes from payload manifests.
- The target contract documents how a target writes into a folder it owns, keeping a later repository target possible.

## Capabilities

### New Capabilities

- `platform-targets`: the target contract for platform packagers and the staged source tree option.

### Modified Capabilities

- None.

## Impact

`packages/control-panel/src/packagers.ts`, the headset launcher packager in `embedded/plugins/platform-headset`, the station packager in the private workspace (adapted there), `docs/packager-setup.md`.
