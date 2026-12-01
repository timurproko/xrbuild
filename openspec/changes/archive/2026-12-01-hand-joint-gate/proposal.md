# Proposal

## Why

The capture bone stabilizer contains isolated joint faults but replacing measured lengths worsens clean fingertip placement, pinch aperture and runtime cost. A gate-only alternative should retain that fault protection while leaving every admitted provider coordinate and score exactly unchanged.

## What Changes

- Add an opt-in gate-only capture kernel reusing shared raw-evidence admission and bounded palm-local holds, with observed/held provenance and no length replacement, model fit, smoothing or prediction.
- Preserve supported finite non-outlier coordinates bit-identically, including supported descendants of held joints; keep acquisition scores separate from gate admission.
- Audit clean gates individually, including ring-finger motion at capture sequence 4802, and retain coherent whole-hand motion without speed rejection.
- Add standalone and SDK-composed benchmark columns on both public recordings and all thirteen existing fault schedules, with explicit pass/fail quality, pinch, coverage and cost targets.
- Declare pre-filter ownership; register through the shared correction hook only if the ingress change has reached the default branch. Otherwise retain a self-contained benchmark-only module and document the remaining registration.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: Add exact-pass-through gate-only correction, bounded provenance and SDK-relative experimental acceptance alongside the existing length-replacing stabilizer.

## Impact

Runtime changes are limited to the opt-in gate kernel, shared gating where necessary, and focused tests. Benchmark adapters/metrics under `packages/sdk/test` and owner-facing correction/results documentation gain additive support; existing SDK defaults, fixture bytes, provider ABI, raw recordings and mesh behavior remain unchanged. Live registration depends on the independently reviewed ingress hook and is not supplied by copying that branch into this change. No device, service, model, private source or private recording is required or exported.
