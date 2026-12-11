# Tasks

Coordinator-approved scope: only the published recordedInputV1 foundation and common coordinator, contract revision 4. These two groups map one-to-one to PR 179's two completed outcomes. Code/tests remain identical to reviewed head `b774d90ed078ba6ef97a52fe44090c52bc91df5e`; no removed work is marked completed. The permanent shared contract is `docs/recorded-input-contract.md` (C1–C9 and future-adapter H1–H5).

## 1. Published generic capability, typed schemas and conformance

- [x] 1.1 Consume merged API/extension-host/library identities and keep `rawHandPublicationsV1` unchanged as a hand adapter; published-boundary tests reject private core imports and hand-only payload aliases under generic names.
- [x] 1.2 Publish `recordedInputV1` typed track/event/target/state operations and codec registration through plugin API/browser-safe context and runtime entries; `packages/plugin-api/test/recorded-input.test.ts` and `surface.test.ts` pin additive exports, immutable copies and no Node-root browser dependency.
- [x] 1.3 Publish normalized replay track/event/checkpoint types, provenance, order, origin tags and codec budgets independent of the file reader; API fixtures distinguish hands/mouse/keyboard and malformed typing/state. PR 181 alone owns the v3 file schema, writer and bounded reader; a later scheduler maps its records to this replay boundary.
- [x] 1.4 Publish `recordedInputConformanceV1` and `createRecordedInputConformanceHarness` from one runtime test module through published testing entries only; surface tests check common/hands/mouse/keyboard subsets and absence from production APIs.
- [x] 1.5 Document generic contract operations, automatic supported-track set, per-kind scope/units/bounds and the capture-writer handoff; check examples preserve the technical plugin/config identity and never claim that schema availability implements native kind delivery.

## 2. Shared multi-track coordinator and kind-owned state

- [x] 2.1 Implement owner-scoped target discovery, all-supported track projection, atomic set adoption/ACK and exclusive home/target-kind leases; `packages/control-panel/test/recorded-input.test.ts` covers unsupported projection, supported-but-disabled/unavailable refusal, late/false ACKs, verified incomplete-prefix metadata/frontier admission and cleanup without partial adoption.
- [x] 2.2 Implement one global credit/ordered event frontier and bounded staging, exact duplicate receipts and control bypass; the same broker test checks same-time mouse→key→hand ordering, no key-up overtaking delayed movement, budget refusal and uncertain consumption reconciliation.
- [x] 2.3 Implement shared virtual position/Pause/seek/range/Out and independent wall watchdogs through a published runtime seam; `packages/runtime/test/recorded-input-source.test.ts` covers 60-second Pause, sparse/empty tracks, per-track gaps, Buffering, no catch-up dropping and Out inside a gap.
- [x] 2.4 Add kind adapter reset/reconstruction/resync hooks and bounded digital-state helpers for checkpoints, keys/repeats/modifiers/buttons/composition and logical pointer capture; the shared generic harness verifies Stop/seek/Pause cancellation, minute-long held-state reconstruction without actions, no restored downs and eligible later re-arming with inert consumers.
- [x] 2.5 Add common typing-transaction, blur-gap and provenance conformance; fixtures include editable/secure synthetic typing without new consent/exclusions, single commit rather than duplicate key/default/text action, no explicit-resume focus pause, no panel/OS redirection and replay/derived-origin exclusion. Mark real CEF/default-action coverage as PR 178 work.
- [x] 2.6 Document input versus wall/app clocks, selected-kind-only cancellation, actual consumer evidence and unknown live-state handling; test examples do not impose hand freshness or one-second history limits on idle digital inputs.

## Workflow follow-up

- After PR 181 merges, plan a new change/PR for former groups 3/4: Hands adapter and scheduler/transport integration. They are outside this completed change, not checked off or silently dropped. The pre-narrowing task detail remains at immutable head `b774d90ed078ba6ef97a52fe44090c52bc91df5e`; H1–H5 remains in the permanent shared contract.
- The future scheduler consumes PR 181's sole `input-recording-reader` export (`input-reader.mjs`), `openRecording(file)` → `{header,tracks,hash,stats,events,checkpoint,close}`. No second parser/index. Capture owns active-time Max enforcement and actual file/journal integrity verification.
- PR 178's managed-app slices consume revision 4 and the common/hands/digital conformance subsets while supplying actual run/document/child-bound kind gates, text/default-action and pointer/cancellation evidence. Foundation fixtures do not certify native delivery.
- No production target is registered here. Future Hands acceptance retains H1–H5, the accepted one-second warm-up/contact oracle and the sole working tracker's first capture-created clip. No device, transport or adapter work starts with this scope correction.
