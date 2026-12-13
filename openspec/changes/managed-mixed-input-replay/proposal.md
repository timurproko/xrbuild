# Proposal

## Why

Managed mouse and hands replay work separately, but the backend rejects a clip containing both supported kinds and cannot derive either kind's sampling frontier from a global successor. One clip must replace the running app's enabled inputs through one acknowledged transport without coupling their fail-open cleanup.

## What Changes

- Deliver one outcome: mixed mouse and hands playback on the existing reader, broker, managed consumer and shared native lane, with generic registered-kind scheduling and one global credit/clock.
- Carry bounded per-kind timing frontiers, reconstruct each track with its registered policy, and apply transport changes to the complete admitted set.
- Bind the existing recorder transport to the unambiguous authorized running managed target without a new chooser or UI; preserve standalone and single-kind behavior.
- Make per-kind cleanup completion independent and report partial/unverified results through existing transport state; never silently continue after dropping an admitted track.
- First repair the two tool-sensitive fixture scratch paths and strengthen the open-finger contact oracle carried forward from the preceding review.
- Cover range/repeat boundaries through the same all-kind reset; add no visible loop control, recording change, keyboard replay, device start or OS input injection.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `recorded-input`: mixed supported-kind admission, per-kind sampling frontiers, common transport/reconstruction and independent bounded cleanup with truthful aggregate failure.

## Impact

Recorder `playback-normalize.mjs`, `playback.mjs`, `server.mjs` and additive timing metadata from the sole `input-reader.mjs`; normalized runtime/plugin API and panel broker; managed/native kind-set control and cleanup aggregation where needed; existing native lane and real-CEF cleanup tables; focused runtime, recorder, boundary/public-build fixtures and contract documentation. Storage bytes, capture adapters, acquisition and current hand/mouse processing semantics remain unchanged.
