# Proposal

## Why

Independent capture and managed-app replay work need one genuinely typed recorded-input boundary and common coordinator before any production target adapter. Publishing that completed foundation separately avoids blocking consumers on the future Hands adapter and recorder transport integration.

## What Changes

- Publish `recordedInputV1` contract revision 4: distinct typed tracks/codecs, bounded immutable validation, target negotiation and normalized integrity metadata, without a file reader or hand-shaped generic alias.
- Deliver the common owner-scoped coordinator: atomic automatic supported-track adoption, one global consumption credit/order, exact consumer ACKs, shared Pause/seek/range/Out clock, reset/release/live-resync hooks and cross-process activity reservation.
- Deliver bounded digital-state reconstruction/neutralization helpers and one test-only common/hands/mouse/keyboard conformance bundle. Synthetic consumers do not advertise production Hands/native typing/pointer support.
- Retain revision 4's cross-owner R1–R3 agreements and H1–H5 in `docs/recorded-input-contract.md`, explicitly separating future adapter/storage obligations from delivered foundation behavior.
- Remove former task groups 3/4 and the unimplemented Hands/provider/postprocessing deltas from this change. A new follow-up change/PR for Hands and scheduler/transport integration will be planned after capture foundation PR 181 merges; no adapter work starts here.

## Capabilities

### New Capabilities

- `recorded-input`: normalized typed replay publication, supported-set admission, global ordering/timeline, integrity metadata, digital state helpers and reusable conformance.

### Modified Capabilities

- `plugin-api`: publish generic recorded-input types/capability and test-only conformance entries with browser-safe boundaries and pinned additive exports.

## Impact

Production and test code is unchanged by the coordinator-approved narrowing from reviewed head `b774d90ed078ba6ef97a52fe44090c52bc91df5e`. The implemented runtime, plugin API and passive panel broker can merge independently; no production replay target is registered. There are exactly two completed implementation outcomes and eleven completed tasks.

Capture PR 181 exclusively owns the v3 schema/writer and sole contained reader/parser/index. The later scheduler consumes its `input-recording-reader` export, not another reader. PR 178's managed-app slices consume this foundation and the preserved revision-4 C1–C9/H1–H5 contract, with actual native consumer/cancellation evidence owned by those slices. No files/settings/provider ABI are migrated, no hardware starts on discovery, and no UI, acquisition, hand processing or application state behavior changes in this delivery.
