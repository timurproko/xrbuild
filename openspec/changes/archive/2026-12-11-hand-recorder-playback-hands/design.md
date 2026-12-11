# Design

## Context

The coordinator narrowed PR 179 to its implemented published recordedInputV1 foundation and common coordinator, contract revision 4. This docs-only scope correction leaves all production and test code identical to reviewed head `b774d90ed078ba6ef97a52fe44090c52bc91df5e`. The historical change/branch identity is retained.

The complete shared contract now lives in [docs/recorded-input-contract.md](../../../docs/recorded-input-contract.md). C1–C9 retain revision 4, including R1 active-time Max, R2 sole capture-reader ownership and R3 verified incomplete prefixes. H1–H5 remain available there as a **future adapter contract**, not delivered Hands behavior or active work in this change. Capture and managed-app consumers can pin that permanent document independently of OpenSpec finalization.

## Goals / Non-Goals

**Goals:** browser-safe typed replay publication; bounded immutable codecs; one owner-scoped coordinator with automatic supported-track adoption, global ordering/credit, isolated replay time, exact consumer ACKs and safe reset/release hooks; reusable test-only conformance and bounded digital-state helpers.

**Non-Goals:** any production replay target; Hands service/page/processing/contact changes; native mouse/keyboard/text delivery; recorder scheduler/range UI/transport integration; capture source/timers/UI; v3 file writer/reader/parser/index; hardware acceptance. No discovery starts a device. No app timers, OS cursor/focus or application state are virtualized.

## Decisions

### Published normalized boundary, not storage grammar

`@xr-build/plugin-api/recorded-input` and `@app/runtime/recorded-input` expose distinct hands/mouse/keyboard codecs, track/event/target/state operations and integrity metadata. Bounded owned immutable copies reject malformed fields, clocks, schemas and budgets. Registering a schema is not registering a target. This avoids a hand-shaped generic API and lets managed-app slices consume the foundation before Hands exists.

Capture PR 181 owns the sole v3 format/writer and contained v2/v3 reader. The future scheduler consumes its `input-recording-reader` export at `embedded/plugins/hand-recorder/input-reader.mjs`; `openRecording(file)` returns `{header,tracks,hash,stats,events,checkpoint,close}`. That integration is outside this PR; core never reads a recorder file or accepts a journal path. No second parser/index is introduced.

### Passive owner-scoped broker and atomic adoption

Core alone registers current targets/consumers. Extensions receive scoped discovery/adopt/send/control/state facades. The panel registers no production target, so passive discovery can return an empty list without enabling playback. All target-supported recorded tracks adopt together; unsupported tracks are reported, while a supported disabled/unavailable kind refuses the set.

`InputActivityRegistry` excludes capture/playback across processes through an exclusive canonical-home `.xrb/input-activity.lock`. Capture has a published reservation facade but still needs to integrate it in its own lifecycle. Abort does not release unverified cleanup; stale locks fail closed without PID/age takeover.

### One global frontier and exact consumer evidence

A lease has one unconsumed-event credit across all admitted tracks. Equal-time ties retain clip order; later key-up cannot overtake delayed movement. ACKs bind role, target, consumer, lease, timeline, operation and relevant track/clip sequences. Controls bypass data credit. Exact duplicate receipts reconcile without reapplying; mismatched/retired ACKs fail. This avoids independent kind lanes that reorder actions and avoids treating enqueue/render/profile success as consumption.

### Separate input and wall clocks

Replay advances only to the next declared due event or Out. Missing due data buffers rather than dropping/catching up; known gaps/empty tails advance. Pause freezes position and serializes acknowledged digital cleanup; seek/range retire old generations. Control/transport/reconstruction watchdogs use independent wall time, not app/render ticks.

R1's active-time capture Max remains a cross-owner contract requirement, not a capture timer delivered here. R3 normalized integrity is checked before gate changes and preserved in state: incomplete prefixes need matching duration/end frontier and explicit reason, and events remain strictly before Out. The sole capture reader must verify actual file structure/hash/frontier before a later scheduler submits that metadata.

### Kind-owned cleanup and bounded state reconstruction

The broker requires reset/consume/release ACKs from registered consumers; bounded digital helpers reconstruct checkpoint/history state silently and neutralize keys/modifiers/buttons/composition/logical capture without restoring presses or replaying historical text. Unknown state stays disarmed. Actual native/DOM cancellation and live-state barriers belong to adapters, not helper-state claims. Failed cleanup remains failed/busy until verified resynchronization.

### One test-only oracle

Runtime owns `recordedInputConformanceV1` and `createRecordedInputConformanceHarness`, re-exported only through runtime/plugin API testing entries. Common and digital fixtures exercise the real broker/helper seams with synthetic inert sinks. The retained hands/contact subset is available to future adapters, but its presence is not passing hand-contact implementation evidence.

## Verification

Focused API/surface/browser-boundary/broker tests (35), runtime clock/digital-state tests (12) and strict type checking passed on `b774d90e`; the narrowing changes no code/tests. Prior requested embedded job steps passed with four documented optional native/Android skips. Public-build recorder/leak gates passed; one prerequisite gallery assertion failed in the batch and passed a focused rerun. These are foundation results, not native typing/Hands/device certification.

For this documentation-only correction, validate pinned OpenSpec and final body, check whitespace/name guard and prove a zero code/test diff from the reviewed head. CI and the existing review continue without a broad local rerun.

## Risks / Trade-offs

- [Schema/helper success mistaken for actual target support] → no production target registration; adapters must prove real consumer/cancellation semantics.
- [Storage versus normalized representation drift] → the future scheduler maps PR 181's sole reader explicitly; no duplicate parser/index or inferred file integrity.
- [Held state or stale ACK activates input] → exact identity/generation fencing, silent reconstruction, neutral/re-arm and failed/busy cleanup.
- [Scope narrowing loses downstream contract] → permanent revision-4 C1–C9/H1–H5 document, with prospective obligations explicitly separate from delivered behavior.

## Migration Plan

Publish additive API package/surface changes and passive panel capabilities without settings/file/provider ABI changes. Existing raw hand publication remains hand-specific. No new hand/provider/postprocessing spec behavior is finalized here. Rollback removes the passive foundation without rewriting clips or presets.

## Follow-up boundary

After PR 181 merges, plan **a new change and PR** for the former task groups 3/4: Hands adapter and scheduler/transport integration. Preserve H1–H5, the single-reader contract, current processing/acquisition/freshness, one-second hand warm-up, contact oracle and approved single transport. That plan/PR is not created in PR 179 and no adapter work starts now. Managed-app slices can consume this foundation and shared contract independently; hardware/reader/transport acceptance belongs to their respective future deliveries.
