# Proposal

## Why

The managed authority and ordered native lane are on main, but neither managed-native kind registry has a real sink. This slice makes synthetic recorded mouse input reach the already-running Desktop app with applied receipts, correct current-view mapping and cancellation that cannot leave buttons held or turn cleanup into a click.

## What Changes

- Implement bounded, DOM-free mouse mapping, checkpoint translation and digital re-arm logic against recorded-input contract revision 4.
- Add document-bound native mouse delivery and app-scoped live fencing/resynchronization, with renderer dispatch receipts rather than native-enqueue acknowledgements.
- Cancel replay-owned buttons, drag and capture on Pause, seek/range, Stop/Out, focus/capture loss and retirement without normal release activation.
- Register only the proven absolute Desktop mouse route in both native and runtime registries. Preserve the existing automatic supported-track policy; keyboard and managed Hands remain unimplemented.
- Extend the existing reader normalization and backend reconstruction for mouse-only synthetic v3 clips, using the existing writer/sole reader and shared clock. Do not expose a new transport or change UI/target-selection policy in this slice.
- Exercise the real mouse backend in the recorded-input CEF fixture, alongside fast pure tests and the existing lane/authority regression cases.

## Capabilities

### New Capabilities

None; extend the existing recorded-input boundary.

### Modified Capabilities

- `recorded-input`: actual managed Desktop mouse mapping, dispatch acknowledgement, source fencing, non-activating cancellation and checkpoint-based replay.
- `app-runtime`: automatic binding of the implemented mouse adapter to the current native consumer, with source-scoped SDK cancellation and honest capability negotiation.

## Impact

Native host presenter/CEF/document bridge and a focused native mouse backend; runtime managed-consumer, mouse adapter, pointer/interaction cancellation and initialization; panel managed state-record negotiation; embedded recorder mouse normalization and reconstruction; synthetic reader-to-CEF tests; recorded-input documentation. Native source changes require a reviewed prerequisite-producer fingerprint update and public-build/embedded-boundary regression checks. No device, mouse-capture producer, file-format migration, keyboard/text replay, managed hand replay, mixed-track transport, new UI, global input hook, window activation or app-state rewind is included. PR 189 is parallel work, not a dependency; use only the merged v3 writer/reader. This is the mouse outcome extracted from umbrella PR 178, not an implementation of its other outcomes.
