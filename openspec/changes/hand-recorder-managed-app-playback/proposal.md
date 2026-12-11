# Proposal

## Why

The Input recorder must repeat the running application's enabled inputs, not just hands. Managed apps currently lack generic track negotiation, document-bound adoption/consumption proof and safe native mouse/keyboard/typing replay; preserving the existing hand-only plan would leave the newly approved scope unimplemented.

## What Changes

- Consume PR 179's `recordedInputV1` revision 3, C1–C9 plus hand adapter H1–H5, through the published plugin/runtime boundaries; no parallel source contract.
- Advertise actual enabled kind/schema/mode support for the current managed native app. Automatically adopt every supported recorded track atomically, report unsupported tracks without claiming delivery, and refuse a failed/disabled supported track rather than silently dropping it.
- Retain exact run/document/Launcher-child authority, retirement, role-separated ACKs and one bounded ordered host lane; generalize it to one global typed-event frontier.
- Add actual native mouse and keyboard/text adapters, including typing into editable/secure fields under the person's non-production testing policy, without new consent/exclusions or OS-wide injection.
- Make mute, Pause, seek/checkpoint reconstruction, cancellation/re-arm and live resynchronization specific to admitted tracks. Preserve unrelated live kinds; retain current hand processing and preset lock only where hands participate.
- Reuse the one existing drawer/transport and generic conformance bundle. Seek repeats input, never app state; focus/no-input gaps do not introduce explicit-resume Pause.
- Propose small implementation PRs for authority/transport, native mouse, native keyboard/text and hand/mixed integration; coordinator approval determines extraction/order before implementation.

This is a plan revision only. The historical branch/change/plugin identities remain stable. User-facing naming is Input recorder; no second plugin, settings reset, track chooser, player or viewport is introduced.

## Capabilities

### New Capabilities

None. The generic `recorded-input` capability and source contract belong to PR 179.

### Modified Capabilities

- `app-runtime`: managed typed-track eligibility/adoption, document fences, ordered consumer delivery, mouse/keyboard/typing, track-scoped cleanup, Pause/seek/live resynchronization and application-scope privacy.
- `hand-input`: managed hands-kind integration uses the shared hand processing/clock/contact/freshness policies without gating mouse/keyboard-only apps on Hand.
- `hand-postprocessing`: current-target correction applies to admitted v3 hand tracks and explicitly normalized v2 input; legacy/distribution exclusions and the Hands scenario remain preserved.

## Impact

- Core: `native/host` presentation/input forwarding, CEF dispatch and document bridge; `packages/runtime` consumer coordination, input ownership, pointer/keyboard/text delivery and hand integration; panel active-run/catalog/capability binding.
- Owner contract: PR 179, `feature/recorder-playback-hands`, commit `2ab4cfb870c3d5914a8a1df93983b56709ba284f`, design section SHARED CONTRACT — recordedInputV1 / revision 3, C1–C9, plus H1–H5. Public capability version remains 1; old hand-only draft names are unpublished, not a supported second API.
- Plugin/capture: the existing `embedded/plugins/hand-recorder` reader/scheduler/transport consumes the generic coordinator; the capture owner supplies v3 separate tracks, checkpoints and clock ordering. Existing hand tap 180 remains hand-specific. Native mouse/keyboard source observation/checkpoint handoff must be coordinated with capture, not implemented as an OS recorder or duplicated writer here.
- Tests: shared common/hand/mouse/keyboard conformance plus actual CEF built/dev fixtures for native event order, default text editing, capture and cancellation. Synthetic fixtures are sufficient for software review; workers do not start the tracker. Physical tracker checks occur later through the coordinator/person using the first recorder-created clip.
- Compatibility: first production scope remains panel-managed native built/dev apps and trusted descendants. Old consumers, unmanaged/packages, browser-only/XR and undeclared modes remain honestly unavailable; no automatic rebuild, hardware start or file/preset migration. Coordinator chooses product order rather than the obsolete fixed hand-first sequence.
