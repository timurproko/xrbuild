# Proposal

## Why

The recorder must repeat input accepted by the running app/module, not only hands, while keeping its current processing and viewport. Before implementing playback or the capture writer, one typed-track contract must coordinate all kinds on a shared timeline rather than disguise a hand-only payload as generic input.

## What Changes

- Replace the unpublished hand-only playback draft with `recordedInputV1`, revision 4 (approved revision 3 plus capture R1–R3): typed kind/schema tracks, one clip lease/clock, atomic supported-track adoption, global ordered consumption ACK/credit, Pause/seek/range/end and per-kind cancellation/live resynchronization.
- Define the normalized replay boundary for typed tracks, original clocks, total cross-track order, gaps/checkpoints and bounded delivery. PR 181 owns the v3 file format, writer and single bounded reader; this PR consumes its `input-recording-reader` export later for scheduler/transport integration, without a duplicate parser/index or file relabelling. Max counts active time, not paused wall time; finalized verified incomplete prefixes remain playable with explicit integrity, while journal directories are never clips.
- First iteration automatically plays all recorded tracks supported by the actual target; unsupported tracks remain stored/reported and no user track toggle is added. Every admitted track must adopt and consume together without silent drops.
- Define keyboard/mouse state, modifiers, text transactions and pointer capture cancellation on Stop/seek/Pause; reconstruct held state without historical actions, duplicated text or app-state rewind. Focus/no-input gaps do not pause until explicit resume.
- Preserve the person's capture policy: all enabled app input kinds including typing, no new keyboard consent/field exclusions, no OS-wide recording, panel/drawer input or Hands orbit/zoom. User-facing name is Input recorder; technical `hand-recorder` identity/config stays stable.
- Deliver this PR's production adapter only for hands in the existing running Hands module. Move correction, filters, mesh, hand clocks/freshness, the accepted one-second seek warm-up (exact comparisons play the In/Out range through) and the revision-2 hand contact re-arm oracle into its hands-kind section; current target settings and retained acquisition remain authoritative.
- Publish one generic test-only conformance harness with hand, mouse and keyboard subsets; retain shared hand-contact fixtures and add cross-track/digital/text/gap cases. Actual native mouse/keyboard/text delivery stays with PR 178, not an inert fixture claim here.

## Capabilities

### New Capabilities

- `recorded-input`: generic typed-track playback coordination, supported-set admission, global ordering/timeline, digital state cancellation and reusable per-kind conformance.

### Modified Capabilities

- `plugin-api`: publish generic recorded input types/registry/capability and test-only conformance entries, not a hand-shaped generic alias.
- `hands-module`: advertise only its hands-kind application input, preserving the existing view/configuration and shared hand reset/contact rules.
- `hand-provider-session`: keep hand raw provenance, acquisition mute and fresh-return semantics as one adapter of the generic coordinator; retain legacy frozen-profile behavior.
- `hand-postprocessing`: use current correction for admitted hand tracks while retaining legacy and distribution exclusions.

## Impact

Planned core work covers published API/codec registration, generic source gates/clock/credit/state/conformance and the Hands service/client/view/stream hand binding. Plugin work stays in `embedded/plugins/hand-recorder`, consuming PR 181's bounded reader for the global scheduler and existing drawer transport. Provider ABI/HANDS layout, technical plugin/config identity and saved presets do not change. App/panel timers, OS cursor/focus and application state are not rewound or globally virtualized.

Coordination: consume merged API/hosting/library (175/177), keep raw hand tap 180 intentionally hand-specific, agree the multi-track writer contract before capture implementation, and have PR 178 pin this revision and implement its actual kind adapters. The coordinator chooses efficient delivery order; no fixed hands-first product requirement remains. The common foundation must be published before either target depends on it; an earlier independent managed slice needs a coordinator-approved extraction, not a duplicate contract. Hardware hand acceptance waits for the capture piece to produce the first real clip; until then fixtures are synthetic.
