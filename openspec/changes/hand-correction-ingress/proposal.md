# Proposal

## Why

Correction declarations and a capture-only refiner exist, but nothing can be selected and exercised in a live app. Connect the shared ingress and existing Hands layer UI so an explicitly selected corrector affects Hands and managed apps consistently while Off preserves today's path exactly.

## What Changes

- Run one trusted synchronous correction module before user adjustment and SDK input, with immutable provider captures, identity/generation fencing, soft 2 ms callback-plus-validation allowances and repeated-failure latched raw bypass.
- Extend the module contract with a filtering policy: `owns-smoothing` supplies constrained capture smoothing and display prediction; `pre-filter` retains SDK filtering/prediction followed by fixed-length restoration along the filtered directions.
- Keep provider scores, native gesture flags and existing native-gesture policy intact. Computed gestures use corrected capture joints, and held joints cannot initiate computed pinch/grab.
- Store Off or one correction layer per hand preset using the existing mesh selector, layer card, on/off, remove, declared settings, quiet autosave, inline status and Retry patterns. Deliver the same checked configuration to Hands and compatible managed apps.
- Provide checked local/run-scoped module activation and a shared registration hook; register the existing capture-only refiner as **Experimental refiner**, using `pre-filter` rather than pretending it already owns smoothing/prediction. The parallel bone stabilizer can register independently without this change depending on its implementation.
- Add a Hands-only faint raw overlay using the existing Display checkbox pattern, matched to the corrected capture and the same user transform/scene mapping. No new control type, message type, page or recorder UI.
- Keep solver budget exhaustion, insufficient measurements and actual execution/validation failure distinct, with targeted ingress, delivery and browser fixtures.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `hand-input`: explicit live correction, filtering ownership, capture-based gestures, fixed-length samples and safe reset/bypass behavior.
- `hand-postprocessing`: module policy/outcomes, checked activation and independent per-preset correction selection without changing mesh semantics.
- `hands-module`: existing-style correction layer controls, shared app/view processing and a drawing-only raw comparison checkbox.

## Impact

- Runtime: `packages/runtime/src/hand-correction.ts`, `hand-source.ts`, `hands.ts`, managed app setup/sampling and a thin adapter around `hand-refiner.ts`; no algorithm tuning or provider ABI/wire changes.
- Panel: correction declaration/catalog, preset persistence and existing managed-run/session configuration delivery, checked same-origin module artifacts, Hands layer/display UI and shared viewport.
- Documentation: update `docs/hand-correction-plugins.md` and `docs/hands.md` to distinguish active live support from deferred distribution/replay work.
- Tests use deterministic fake modules, provider-shaped captures and isolated local consumers, not private workspaces or real devices. No full local suite is required.

## Deliberately Deferred Roadmap Work

This slice pulls only the minimum selection, checked live loading and drawing comparison seams forward from the six-slice roadmap so the person can try a module now. It does not complete all later slices:

- Corrected-frame recording, correction-aware recording format/versioning, frozen replay identities and corrected replay reproduction remain later slice 5 work. Existing raw bytes/readers stay unchanged; retained replay is correction-off.
- Frozen correction modules/settings in Desktop/headset packages, source exports and web publications, redistribution/notices and offline snapshot acceptance remain later slice 4 work. These outputs do not claim correction; existing package behavior stays unchanged.
- Broad real-module benchmarking, physical accuracy/device proof, private mesh-fitter integration and full downstream integration acceptance remain later slice 6 work. The experimental refiner is not promoted as a quality improvement.
- Plugin-owned temporal adaptation for the full refiner remains follow-up work; both filtering policies are supported here, but the capture-only experimental adapter truthfully uses `pre-filter`.
- Existing Hands/app mesh validity-limit drift and contradictory unrelated mesh package wording are separate work, not corrected by this change.
