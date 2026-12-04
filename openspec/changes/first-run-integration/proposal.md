# Proposal

## Why

The shared optional help link must not reach packages before the native consumer accepts its declaration and can open it safely. Deliver the native prerequisite parser and trusted external-help bridge first, independently of the shared-view revision.

## What Changes

- Accept optional exact helpLink metadata with bounded plain caption and strict HTTPS validation, including conservative host validation at the native boundary.
- Expose a no-target help operation only to the current trusted dialog. Open only the immutable host-declared URL in the default system browser; preserve navigation and popup denial.
- Preserve declarations without helpLink, existing picker/install/cancel/hide behavior, shared resources and production package refusal unchanged.
- Add native parser, shared-validator corpus and real CEF injected-opener coverage, with fresh native validation and broad suites in CI.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `packaged-prerequisites`: native optional-help validation, immutable external opening and omission compatibility only.

## Impact

Native prerequisite contract/dialog and tests, native CI fixture enrollment and prerequisite documentation. No shared adapter, stylesheet, lifecycle or production package/export admission change. The scope was explicitly narrowed after review so native support can land before the shared-view change.

## Explicitly Deferred Follow-up Work

Original outcomes 2–5 are not delivered by this PR and are not acceptance claims:

- Packaged-only no-Cancel policy, disabled stationary Install and safe close cancellation, preserving the shared layout and panel behavior.
- Reviewed native artifact and Desktop/station-style target enrollment with the complete local hand/prerequisite closure in both Embed modes.
- Desktop-native export with exact destination-bound resource/tool/configuration provenance and extracted-artifact reconciliation.
- Real built-package first-run acceptance for skeleton responsiveness, picker defaults/filter, install/activation, cross-app reuse, tamper repair and close/quit/crash recovery.

These require a new PR after this native slice and the shared dialog merge. Online app-content acceptance must also consume the separately owned published-page admission work. Private installer/hardware, different-account and proprietary-data measurements remain separate; no private source or user provisioned data enters this public change.
