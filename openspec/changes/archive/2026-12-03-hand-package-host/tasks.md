# Tasks

These three groups match the draft PR's Implementation outcomes in order. They cover C2a only; C2b/C2c and private migration are separate changes described in design.md. C2a implementation and its fixture coverage are complete; the evidence limitations below and in the owner documentation remain explicit.

## 1. Hosted targets preserve the complete frozen hand configuration

- [x] 1.1 Make verified config bytes and the corresponding deeply frozen target metadata one authority for provider settings, skeleton profile, mesh descriptor/settings and supported auxiliary config; regression-test Desktop and modern/legacy target fixtures against roles-only serialization without changing the existing complete Desktop behavior.
- [x] 1.2 Preserve config bytes and relative mesh/provider paths through Desktop/native-source mapping, removing target-time config rewriting; cover both Embed values, saved-preset mutation after freeze, multiple selected providers, None/off/no-Hand exclusions and explicit correction omission in staging/source/package tests.
- [x] 1.3 Document authoritative config consumption in the packager and prerequisite contracts; compare installed/config fixture hashes to the staged snapshot and retain existing Run/Publish, source-export, UI and public web-target behavior checks.

## 2. Final hosted hand artifacts reconcile installed paths and SHA-256 before publication

- [x] 2.1 Add a versioned immutable hosted artifact plan with closure-derived expected destination hashes, total required-file coverage and explicit deterministic target metadata; tests reject missing config/models/notices/runtime `.lib`, unsafe/colliding mappings, dropped profile/mesh settings and forged target receipts.
- [x] 2.2 Add reviewed streaming ZIP readback plus generic installed-namespace reconstruction for hash-named containers; exercise actual final ZIPs and a neutral station-style fixture with changed/extra/missing/duplicate/case-colliding entries, malformed records, path traversal, corrupt blobs and format-native digest disagreement.
- [x] 2.3 Integrate fresh quarantined target generations, post-build readback and exact-byte exclusive publication into the shared hosted Hand path and Desktop; tests preserve prior output on target/verification/cancellation failure, detect inspect-to-publish replacement, retain input fingerprint checks on success/failure and preserve existing non-Hand/web compatibility.
- [x] 2.4 Document the format-adapter contract and migration refusal for incomplete Hand adapters, with no private target edits; cover legacy Hand adapter refusal, supported adapters, full required runtime retention, 64-bit byte accounting, manifest/member/archive limits and bounded streaming/cancellation with large synthetic inventories.

## 3. Packaged mesh verifies asynchronously before its full processor preparation allowance

- [x] 3.1 Implement an indexed exact-membership/hash verifier with a separate Verifying deadline, cancellable streaming/enumeration and phase/generation fences before contained spawn; native fixtures cover missing/changed/extra/linked/case-colliding files, timeout, Stop/owner retirement at the phase transition and no late processor launch.
- [x] 3.2 Begin Preparing only after verification, preserving the initial-consumer, admitted-consumer, frame, progress and owned-tree cleanup bounds; rebuild native packaged-mesh/host tests and cover connected hashing beyond preparation/30 seconds, absent consumer expiry, full post-verification preparation, malformed output, crash and uncooperative descendants.
- [x] 3.3 Add consumer-only verification-state negotiation and SDK validation/status support without changing processor/provider capabilities or UI styling; runtime/native compatibility tests cover new/old hosts and clients, no premature applied/drawing state, unchanged skeleton/gesture results and unchanged panel-owned preparation behavior.
- [x] 3.4 Measure cold/warm verification separately from preparation for the available full CPU inventory, choose a finite evidence-backed margin under the five-minute ceiling, and document counts/bytes/time/memory/disk plus unavailable real-runtime/hardware evidence; large fixture tests cover 32,768 members and manifest limits without claiming hardware or licensed-runtime acceptance.

## Workflow follow-up

- C2b supplies audited neutral native artifacts and built-app/default offline native Desktop export; C2c supplies canonical published HTTPS top-frame admission with host/page/route/epoch-bound credentials and an authenticated host-page-bridge transport when browser loopback policy requires it.
- Both Embed values always carry the selected tracker and CPU mesh closure. This plan does not equate that inclusion to currently working published-content execution.
- Private target/provider/runtime declarations and real relocated/read-only/different-user/device/installation acceptance remain outside this core-only change. Missing optional user data and shared first-run provisioning belong to their separate contract, not this PR.
- The baseline isolated live SDK browser failure is not repaired or weakened. Implementation touches adjacent mesh state/client code and must disclose that overlap rather than claiming the known failure is unrelated without evidence.
