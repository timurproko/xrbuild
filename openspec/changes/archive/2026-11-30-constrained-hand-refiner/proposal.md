# Proposal

## Why

Independent joint measurements can contain impossible bone lengths, isolated jumps and unsupported coordinates that destabilize downstream geometry fitting. A provider-independent constrained solver is needed as a reusable library before a separate correction stage can adopt it.

## What Changes

- Add a dependency-free TypeScript hand-kinematics module with a pure causal step API, exact fixed-length forward kinematics and explicit correction provenance.
- Calibrate per-hand lengths from a short fully supported stable window, retaining scaled defaults until accepted calibration and holding accepted anatomy until reset.
- Fit palm and fingers robustly using only current provider scores, measured geometry and past refined state, with anatomical limits that preserve thumb opposition.
- Add deterministic synthetic motion/fault regressions and an isolated CPU-cost runner that a separate stability harness can import without integration dependencies.
- Export the library through a dedicated runtime subpath; do not enable it in live input, mesh, gestures or recording paths.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: Add an explicitly invoked standalone constrained-refinement contract, without changing shared processing defaults or the existing provider evidence contract.

## Impact

Planned implementation: `packages/runtime/src/hand-refiner.ts` (and package-local math helpers only if needed), `packages/runtime/package.json` export `@app/runtime/hand-refiner`, focused tests and CPU runner under `packages/runtime/test/`, and library usage documentation in `packages/runtime/README.md`. Keeping all source inside the standalone runtime makes the same pure API importable by a future correction plugin and by independent benchmarks, without a renderer, device, external model or private assets. Existing ingress, host/wire ABI, mesh protocol, profile UI and live filtering are unchanged. No new runtime dependencies or private source are introduced.
