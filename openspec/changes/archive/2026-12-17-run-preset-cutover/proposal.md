# Proposal

## Why

Run currently launches from page controls and personal defaults, while Build, Export and Headset Publish can read a different saved Run record or a separate set of values. Cut over to the revisioned per-platform app preset model so what the panel shows is what the operation admits, without letting queued work, live edits or a delivery target substitute a different preset.

## What Changes

- Run (native and Browser preview), Publish, Build and Export resolve the current Run platform's matching preset or its checked Custom working values. Use a server-owned active Run slot, then capture one immutable settings snapshot bound to the displayed reference revisions; recheck capability/ownership without swapping preset values.
- **BREAKING:** Retire the old Run preset library and only the superseded per-app preset selections, without importing them. Keep project manifests, other app settings, standalone Hands and Debug libraries and all existing artifacts intact.
- Resolve references to one Hands preset and the selected Debug layouts at admission. Keep unavailable selections visible and block managed Run with a specific reason. Bind explicit monitor choices locally and verify the same target at window placement, with no fallback. Enforce the shared 64-card Debug overlay limit, prevent deleted layout IDs from being reused, and keep authorized live changes temporary.
- Keep publication and package identities, route, target, version, Embed and signing independent. Headset settings reach the actual published page; building its launcher does not update that page. Export continues to apply its own portable boundary.
- Do not move or redesign Run/Settings controls, remove chips, duplicate the preset menu or introduce the Debug multi-select UI here. Those belong to the next PR.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: current-platform intent, operation admission and target-specific delivery, replacing the old Headset Build-slot and legacy record fallback contracts.
- `control-panel`: store/selection retirement, request authority, and run-scoped overrides while preserving the existing workflow surfaces.
- `hands-module`: resolve references without redirecting explicit missing choices or re-reading them at execution.
- `hand-input`: distinguish managed Browser Run refusal from intentional Hand-Off projection in non-Headset Publish.
- `debug-module`: resolve a set of layout references, enforce the aggregate overlay limit and keep saved and live behavior separate.
- `controller-mappings`: preserve app-owned bindings and clarify the staged-page versus installed-launcher boundary.
- `source-export`: make the runtime snapshot and local portable projection explicit for standalone and packager-requested source.

## Impact

Control panel Run resolver, PR 2 store and working-copy adapter, page and action routes, native and Browser launch, Debug adapter, staging inputs and publication consumers. No new runtime or external dependencies, no new packager ABI, no private workspace changes. App settings, component parameters, UI Kit, calibration and signing remain in their current stores and are not preset values.
