# Proposal

## Why

The merged replay foundation (PR 179) coordinates typed input but registers no production target, while merged capture storage (PR 181) now supplies the single bounded reader. Completing the former Hands and scheduler/transport groups lets the existing running Hands session consume recorded raw input through its current processing, without replacing acquisition, configuration or viewport.

## What Changes

- Add a published hand replay processing/reset/input-clock seam that retains current correction/filter/geometry/mesh policy and the shared H1–H5 contact re-arm oracle. Keep original wall clocks for control, correction CPU and mesh dispatch safety.
- Register only an authenticated, explicitly running standalone Hands consumer with hand-kind support. Retain the same worker/acquisition lease and bounded muted live drain; release returns only through fresh sequence/capture watermarks. Managed-owned Hands is not a second app target.
- Add recorder-side scheduler/normalization consuming PR 181's `input-recording-reader` export, never a second file reader/index/parser. Preserve v2 normalization, verified incomplete prefixes, all-supported track projection and one global credit/order; handle storage metadata as ordered non-activating state, never fake hands or silent sequence loss.
- Bind the approved existing drawer strip and singular selection to acknowledged playback/range/position state. Keep hand-recorder technical identity, no chooser/player/speed/loop, and no Play/Stop tooltips. Capture source/Record UI remains its separate owner's work.
- Document delivered versus still-unsupported targets. Preserve the revision-4 C1–C9/H1–H5 contract and the accepted one-second hand warm-up.

The coordinator withdrew the archived foundation link repair from this PR; it remains the separate crew backlog task `recorded-input-archive-link`. Functional/product scope is unchanged, and no archived document or workflow guard is changed here.

## Capabilities

### New Capabilities

None; extend the existing replay, Hands and plugin boundaries rather than introduce a competing coordinator or storage capability.

### Modified Capabilities

- `recorded-input`: single-reader scheduler integration, lossless state-record normalization, lifecycle/range/credit reconciliation and existing strip behavior.
- `plugin-api`: additive published hand-processing and ordered state-record seams with pinned browser-safe entries, no private core paths.
- `hands-module`: hands-only production target, preserved current processing/view, bounded causal warm-up, hand contact safety and acknowledged drawer integration.
- `hand-provider-session`: retained muted acquisition/drain and fresh live return, separating new current-target input from legacy frozen-profile replay.
- `hand-postprocessing`: current correction/mesh for admitted hand input with explicit input/wall clocks and retired-result fences, without enabling correction snapshots/distribution.

## Impact

Base is main `d2726228f4cf9c2e47bba4c9e51d00f759403e7f`, including merged foundation `e9ff41c5dd1ba3d08e96d5592c1bdcaa9a58f324` and capture storage PR 181. Planned code is runtime hand/interaction/mesh seams, core Hands session/page/view/stream and recorder scheduler/server/browser binding, plus focused fixtures/docs/API pins. No new capture source/writer/reader, native managed-app delivery, OS macro, settings/file migration or extra viewport is included.

The coordinator confirmed PR 181 merged and authorized implementation after this complete plan is published, unless a product decision appears. This planning delivery itself contains no playback implementation. Real acceptance uses only the person's sole working tracker and the first real clip created by capture; until capture lifecycle is usable, fixtures remain synthetic and do not claim device/native typing success.
