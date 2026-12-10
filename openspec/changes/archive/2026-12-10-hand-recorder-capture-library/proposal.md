# Proposal

## Why

People need a reviewable hand-recording library in the panel they already use, without a separate player or replacement processing settings. Deliver neutral plugin slots and the real library/settings UI first; native observation, capture and playback are independently owned later changes.

Approved UX reference: [portable drawer and Record button states](reference/recorder-proposal.html), with [the eleven settled decisions](reference/README.md). Mock data is synthetic; specification text and those settled decisions take precedence. Future-state fixtures do not expand this delivery's scope.

## What Changes

- Publish selected-owner panel-extension lifecycle, a Node-free browser contract, after-Pause contributions and owned console tabs through the public plugin API.
- Add the core-owned embedded `hand-recorder` plugin, owning its library UI, readable v2 validation/formatting and local metadata operations. Core stays neutral.
- Mount Recordings beside Jobs, Logs and Debug, including its status-bar opener, centered empty state, flat single-selection name/time-range rows, shared Apps inline editor and named delete confirmation.
- Provide one fixed transport below the toolbar with position, persisted non-destructive In/Out and time. Record, Play and Stop remain honestly disabled with unavailable-capability guidance; no capture state or playback is claimed.
- Offer Max clip duration through ordinary plugin Settings: default 120 seconds, integer range 5–600, step 1, revision-safe persistence and validation guidance.
- Resolve the library only below the server-supplied integration home. Keep raw UUID JSON immutable, metadata revisioned, operations bounded/contained and existing legacy data unchanged.
- Keep the approved reference folder and eleven decisions as the end-state UX contract, not evidence that deferred backends exist.

## Capabilities

### New Capabilities

- `panel-plugin-contributions`: selected-owner activation, published server/browser contracts and owned header/console contributions with bounded cleanup.
- `hand-recorder`: local readable-recording validation, settings, revisioned library editing and the approved staged console UI.

### Modified Capabilities

- `hands-module`: permit plugin global header/console contributions without sidebar recording sections or legacy tool mounting.

## Impact

- Core panel: contained owner dispatch/assets/routes, plugin lifecycle/busy rules, shared UI facade, run-control mounts, console/status bar.
- Published plugin API: additive 1.1 package and version-one contracts, pinned surface, Node-free browser entry and public test-only browser helper. Merged PR 175's published API is the baseline.
- Embedded workspace: plugin manifest/server/browser/format/library, owner tests and documentation; no external runtime or private source.
- **No native host, headless publication, acquisition transport, provider ABI, capture writer, deadline or recorded-input implementation changes.** Motion data remains private local data, excluded from app/package/source delivery.

## Approved delivery boundary

The person narrowed this existing approved change to **exactly two outcomes**:

1. Neutral published plugin contribution slots.
2. Embedded recorder, standard Max clip duration setting and real Recordings drawer/local library UI.

The former raw-tap and capture outcomes leave PR 177. **Raw native tap, capture wiring/saving/current-max feedback, Hands playback and managed-app playback each belong to separate changes/PRs with their own plans and owners.** The coordinator manages dependencies; this worker does not implement those backends. Record and Play cannot become enabled merely because the UI is present.

The original PR-175 dependency is satisfied: it merged before implementation. This scope revision is explicitly approved; it does not change any settled UX decision or authorize a merge.
