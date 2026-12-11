# Proposal: Desktop delivered-input seam

## Why

Desktop currently submits a limited set of mouse/key messages to the embedded browser without observing what reaches the actual app document or verifying its applied Pause state. A later recorder slice needs an authenticated delivered-input producer, not host enqueue intent or an OS macro hook.

## What Changes

- Re-scope this existing change and PR to **Desktop delivered-input seam only**: publish a bounded read-only producer for enabled mouse/keyboard/text input delivered to the current managed Desktop document. It records no clips and does not enable the recorder's digital tracks.
- Complete app-scoped native forwarding for absolute movement, wheel, supported buttons and keyboard/character/composition input; observe resulting trusted document events, focus/capture boundaries and correlated text/edit transactions rather than counting send calls as delivery.
- Bind grants and publications to the actual run, browser/main frame, document/source generation, app surface and enabled policy. Navigation, renderer loss, replacement and ownership loss retire the producer; no page/extension can mint producer authority.
- Add run/document/command-bound **consumer-applied** Pause/Resume frontiers, uncertainty from intent, authenticated reconciliation and a five-second wall deadline; keep control available while rendering is paused.
- Publish immutable bounded source/event/control descriptors, original clocks/mappings, sequences, idle availability and explicit overflow/loss/unsupported reasons through an additive owner-scoped capture subscription capability.
- Mark keyboard/text target sensitivity as secure, ordinary or unknown, including password fields and transaction-wide conservative propagation. Keep local typed-text privacy documentation, including the warning that future clips/partials may contain what the user typed. Refusal versus redaction is a coordinator question below, not a silently changed capture policy.

No new visible surface or contract exception: presence belongs in state and accessibility descriptions only. This seam supplies state; recorder accessibility wiring, mouse/keyboard clip capture, writer/recovery/Max integration, playback and browser-platform capture are later work.

## Capabilities

### New Capabilities

None; extend neutral capture hosting and the existing privacy documentation requirement.

### Modified Capabilities

- `input-capture-targets`: authenticated delivered-input producer, applied Desktop control frontiers, provenance, bounded subscriptions, mode/focus boundaries and secure-target classification.
- `hand-recorder`: privacy documentation for the future typed-input source, without implementing track capture or changing current availability/files/UI.

## Impact

Native host changes are required in presenter input forwarding, browser/renderer context and message handling, document authority wiring, host control transport and tests. Runtime Pause application, panel run lifecycle/capture hosting and published plugin API types/surface inventory also change. No native provider ABI, storage schema, existing raw-hand API, settings/library identity, file reader or replay grant changes.

Native protocol/state and document delivery can be tested without a device or physical display using pure state tests, an isolated hidden-window translator fixture and the real software-rendered windowless browser harness. Physical keyboard layout/IME behavior, OS clipboard shortcuts and real focus/capture feel remain explicitly unverified by those tests; see design.md for the synthetic coverage boundary. A skipped native fixture is not acceptance.

## Question for coordinator: future secure-input capture

**Should the later capture slice refuse on secure/unknown input rather than redact it? Recommendation: refuse new capture while the current sink is secure/unknown, and stop an active take before the first secure/unknown event with an explicit incomplete safe prefix.** Redaction would silently change typing, key defaults, shortcuts and later replay behavior, and masking text alone still leaks physical key data. This changes the earlier all-typing capture policy only if explicitly approved; neither option is implemented by this seam. The seam marks sensitivity and retains bounded transient evidence, never writes it to a clip or routine log.
