# Proposal

## Why

The prerequisite pipeline merged in #109 stages the complete selected CPU hand closure, but target metadata can still be reduced to roles, final artifacts are not universally reconciled, and native hashing spends the processor's preparation allowance. Preserve the verified closure through its native consumers before claiming working portable hand packages.

## What Changes

- Deliver **C2a of three C2 pull requests** here: complete frozen host configuration, final archive/reconstructed-install reconciliation, and independently bounded asynchronous native verification.
- Make the verified staged `config.json` authoritative for provider settings, skeleton profile, mesh descriptor/settings and supported auxiliary configuration; retain roles as selection metadata, never as a replacement config.
- Derive expected installed paths and SHA-256 from the immutable closure, inspect final artifact bytes, reconstruct the installed namespace and reject dropped, changed, duplicate, unexpected or unsafe managed files before publishing. Retain required runtime libraries and operational files without target-side pruning.
- Provide the generic hosted-target reconciliation contract and station-style hashed-container fixtures, without editing a private target. **BREAKING for incomplete hosted Hand target adapters:** a target unable to reconstruct and reconcile its hand payload must refuse with migration guidance, not report a working package. Preserve existing non-Hand compatibility paths.
- Separate Verifying from Preparing in the packaged host. Hash exact membership off the input thread under a finite cancellable verification deadline; begin the processor allowance only after verification, preserving consumer/epoch and owned-tree cleanup fences.
- Keep CPU-only policy, correction omission, current UI styles/dialogs, live Run/Publish behavior and Embed-independent tracker/mesh inclusion unchanged.
- Defer **C2b** (genuinely neutral native artifacts plus included built-app/offline Desktop export) and **C2c** (canonical published HTTPS top-frame admission and authenticated host/page/route/epoch mesh bridge) to separately approved changes. This PR does not claim either delivered.

## Capabilities

### New Capabilities

None; extend the existing delivery and hand lifecycle contracts.

### Modified Capabilities

- `build-pipeline`: authoritative full portable config and closure-derived final hosted payload reconciliation.
- `platform-targets`: reconstruction of final artifact/install paths through a reviewed format adapter before publication.
- `hand-postprocessing`: asynchronous Verifying with an independent finite allowance and compatible lifecycle reporting.

## Impact

Primary code areas are `packages/control-panel/src/{packagers,package-staging,build-pipeline,target-access}.ts`, `packages/desktop-package/src/packager.ts`, shared artifact verification helpers, `native/host/src/packaged_mesh.cpp`, and runtime mesh state negotiation/validation. Existing Desktop full-config behavior and the public web target's signed-asset checks are regression baselines, not newly invented features. Native/source staging consumers retain the same frozen config; offline source-export launch changes wait for C2b.

Tests cover actual ZIP readback, public target regression checks, generic container reconstruction and native watchdog/cleanup races using neutral fixtures. No private workspace, UI styles/dialogs, tracking algorithm, GPU runtime packaging, first-run model provisioning or device acquisition changes are included. Real full-runtime timing, relocated/read-only execution and owner hardware/install acceptance remain explicit evidence requirements, not inferred from fixtures.
