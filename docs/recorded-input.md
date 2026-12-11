# Recorded input foundation

`recordedInputV1` is the published normalized replay boundary, not a file reader or an OS macro API.
The capture foundation owns the v3 file format, writer and **single bounded reader** (PR 181).
That reader maps records/checkpoints into this boundary; playback must not read or reinterpret files itself.
The existing `rawHandPublicationsV1` remains a read-only hand-specific publication capability.

## Entries and support

- `@xr-build/plugin-api/recorded-input`: browser-bundle-safe data/types, codecs and validation. No Node imports,
  file access, testing controls, acquisition or target registration. The Node main entry re-exports this block.
- `@app/runtime/recorded-input`: the same normalized boundary for core adapters.
- `@xr-build/plugin-api/testing` / `@app/runtime/testing`: `recordedInputConformanceV1` and
  `createRecordedInputConformanceHarness`; never import these into production apps/plugins.
- An extension's Node context has optional `capabilities.recordedInputV1`. Its browser contribution uses the
  existing owner-scoped extension requests/state, not the Node API root or another app's private ingress.

Schemas are not target support. The Hands, native mouse/keyboard/text, browser and controller adapters must
independently prove their actual consumer/cancellation semantics before registering any eligible target.
No device is started by importing these entries or discovering an empty target list.

The technical plugin ID/config/folder remains `hand-recorder`; its user-facing name is Input recorder.
Keep the existing single drawer, flat name/range rows and one transport; no per-track chooser is added.
All recorded tracks supported by the actual target are admitted automatically. Unsupported tracks remain
reported, while an unavailable/disabled **supported** track refuses the whole computed set.

## Normalized records, not another storage format

`RecordedInputTrack` declares source owner/ID/epoch, clock mapping/uncertainty, input stage, units and
kind/schema/mode. `RecordedInputEvent` declares per-track/global clip sequence, offset in milliseconds,
original timing provenance, origin and distinct typed data. Same-time events retain their clip sequence.
Do not confuse internal milliseconds with the existing metadata sidecar's seconds.

`RecordedInputCodecs` validates owned deeply frozen copies. Default limits are independently bounded:
hand observations 2 MiB / at most 255 hands, mouse envelopes 8 KiB, keyboard envelopes 64 KiB with text
limited to 16,384 UTF-16 units. Unknown fields, accessors/prototypes/cycles, invalid numbers/layout/state,
wrong schema and oversized records fail rather than truncating. Future kind codecs register independently.
These are transport budgets, not the capture writer's aggregate clip limits or proof of native fidelity.

The keyboard codec distinguishes key transitions from text/composition transactions. Transaction IDs are
positive increasing integers within a track timeline. `route: key` permits the key/default editing route;
`route: text` requires key defaults suppressed and a single explicit text commit. A native adapter must honor
that distinction; injecting both native characters and explicit text would type twice. The policy includes
app typing in editable/secure fields with no new consent or field exclusion. Use synthetic non-production
text in fixtures and keep real payloads/partials out of logs, telemetry, app packages and source exports.

## Consumer evidence and ordering

Adoption, consumption, reset and release acknowledgements are different roles. Each is bound to the exact
target/consumer/lease/timeline and operation. A profile ACK, socket receipt, CEF enqueue or rendered mesh does
not substitute for actual input consumption. There is one global unconsumed-event credit, not one per track;
a slow pointer/hand event cannot be overtaken by key-up. Controls/cancellation bypass data credit.

A declared next offset permits real idle gaps and empty tails to advance to Out. A missing due event freezes
shared position as Buffering, not a dropped event or catch-up burst. Digital idleness has no hand freshness
timeout. App-focus boundaries cancel affected digital state then leave an ordinary gap; they do not steal
focus or introduce a Pause-until-explicit-Resume mode.

Pause freezes replay time but neutralizes leased keys/buttons/modifiers/composition and logical pointer
capture. Seek reconstructs input state silently from the capture reader's checkpoint plus intervening
transitions, including keys held minutes earlier; it cannot retype old text or rewind application state.
Checkpoint-held controls require release/neutral then a later eligible press, not automatic restoration.
Actual sink cancellation may be observed by app code; this is not universal side-effect rollback.

Hand-only correction/filter/mesh, contact re-arming and the accepted one-second causal seek warm-up belong
to the hand adapter, not digital reconstruction. Exact comparisons play the selected In/Out range through.
Control/transport/CPU deadlines always use wall time, never a globally patched application clock.

## Shared conformance

The immutable fixture bundle has common, keyboard, mouse and hands subsets, including the retained
`contact-rearm-after-discontinuity` oracle. A harness driver dispatches through the **actual** adapter seam,
drives consumer work and snapshots observable state. Advancing its test wall clock alone neither consumes
input nor fabricates an ACK. A failing expected trace fails the test, not the oracle. Inert consumers prove
foundation mechanics only; actual hand contact/CEF/default-text coverage remains with the target adapters.
