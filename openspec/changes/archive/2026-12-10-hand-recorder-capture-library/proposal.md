# Proposal

## Why

People need a reviewable hand-recording library in the panel they already use, without a separate player or replacement processing settings. Deliver neutral plugin slots and the real library/settings UI first; native observation, capture and playback are independently owned later changes.

Approved UX reference: [portable drawer and Record button states](reference/recorder-proposal.html), with [the eleven settled decisions](reference/README.md). Mock data is synthetic; specification text and those settled decisions take precedence. Future-state fixtures do not expand this delivery's scope.

## What Changes

- Publish selected-owner panel-extension lifecycle, a Node-free browser contract, after-Pause contributions and owned console tabs through the public plugin API.
- Add the core-owned embedded `hand-recorder` plugin, owning its library UI, readable v2 validation/formatting and local metadata operations. Core stays neutral.
- Mount Recordings beside Jobs, Logs and Debug, including its status-bar opener, centered empty state, flat single-selection name/time-range rows, shared Apps inline editor and named delete confirmation.
- Provide one fixed transport only when the library contains recordings, with position, persisted non-destructive In/Out and time. The empty drawer shows only its standard centered note. Record/Play/Stop remain honestly disabled; Play/Stop have visible labels and no tooltips, and the disabled empty-library trash action has tooltip Delete.
- Offer Max clip duration through ordinary plugin Settings: default 120 seconds, integer range 5–600, step 1, revision-safe persistence and validation guidance.
- Resolve the library only below the server-supplied integration home. Keep raw UUID JSON immutable, metadata revisioned, operations bounded/contained and existing legacy data unchanged.
- Keep the approved reference folder and eleven decisions as the end-state UX contract, not evidence that deferred backends exist.

## Capabilities

### New Capabilities

- `panel-plugin-contributions`: selected-owner activation, published server/browser contracts and owned header/console contributions with bounded cleanup.
- `hand-recorder`: local readable-recording validation, settings, revisioned library editing and the approved staged console UI.

### Modified Capabilities

- `control-panel`: keep visible Ready and a fixed centered run-status slot; simplify Session closed to an address-only button-less dialog while preserving recovery and quiet plugin polling.
- `hands-module`: permit plugin global header/console contributions without sidebar recording sections or legacy tool mounting.

## Impact

- Core panel: contained owner dispatch/assets/routes, plugin lifecycle/busy rules, shared UI facade, run-control mounts, console/status bar.
- Published plugin API: additive 1.1 package and version-one contracts, pinned surface, Node-free browser entry and public test-only browser helper. Merged PR 175's published API is the baseline.
- Embedded workspace: plugin manifest/server/browser/format/library, owner tests and documentation; no external runtime or private source.
- **No native host, headless publication, acquisition transport, provider ABI, capture writer, deadline or recorded-input implementation changes.** Motion data remains private local data, excluded from app/package/source delivery.

## Approved delivery boundary

The person narrowed the backend scope to UI/library only, then explicitly approved a **third UI-polish outcome**:

1. Neutral published plugin contribution slots.
2. Embedded recorder, standard Max clip duration setting and real Recordings drawer/local library UI.
3. Fixed visible Ready/status slot on all shared run headers, minimal empty Recordings and concise tooltips, quiet plugin polling on session closure, and an address-only button-less Session closed dialog with preserved automatic recovery.

The former raw-tap and capture outcomes leave PR 177. **Raw native tap, capture wiring/saving/current-max feedback, Hands playback and managed-app playback each belong to separate changes/PRs with their own plans and owners.** The coordinator manages dependencies; this worker does not implement those backends. Record and Play cannot become enabled merely because the UI is present.

The original PR-175 dependency is satisfied: it merged before implementation. These scope refinements are explicitly approved and supersede the mock's empty transport/tooltips where stated. They do not authorize a merge. The same change is redrafted for this addition; the prior bot finalization stays in history and acceptance is regenerated only by delivery automation.
