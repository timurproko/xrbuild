# Proposal

## Why

Native mouse replay is implemented, but its transaction machinery is mouse-specific and an unconfirmed cleanup can quarantine live input indefinitely. This change extracts a shared per-kind native lane while preserving mouse delivery and bounds every native-owned cleanup after core-lane loss.

## What Changes

- Extract CEF-free per-kind ownership, data/reserved-cancel slots, tokens and Consumer/Blur/Takeover/Lost bookkeeping into `recorded_lane.h`; route mouse through the shared bridge machinery.
- Keep ordinary mouse packets, refusal codes, dispatch/default behavior and the production 5000 ms deadline unchanged.
- Bound cleanup with one terminal invariant: expiry or any unverified end disarms exact tokens, frees both slots, releases ownership and returns the owner's live input fail-open. Report cleanup-unverified instead of claiming the app's old press was released; replay admission may remain unavailable without muting live input.
- Make the adopt-cancel regression deterministic with native deadline 20000 ms and cover unconfirmed takeover, Pause and release on core-lane loss through real CEF.
- Retain the approved managed-hands follow-up tasks and clock decision in design.md as a handoff, not delivered capability. Hands replay, frontier negotiation and runtime/recorder changes are outside this PR.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `recorded-input`: shared per-kind native lane and bounded cleanup after core-lane loss, with unchanged mouse behavior.

## Impact

Native host bridge and focus hooks, the CEF-free lane header/test target, real-CEF regressions, prerequisite-producer enrollment and recorded-input documentation. No runtime, recorder, file-format, UI, keyboard or managed-hands implementation is delivered here. No provider or device is started or reconfigured.
