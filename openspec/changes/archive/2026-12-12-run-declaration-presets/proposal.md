# Proposal

## Why

The person’s goal is “the run presets functionality is a shared contract, so we do not hardcode it for every platform … if an additional parameter is added to a platform it is supported by the preset system automatically.” PRs 191, 196 and 197 supplied the models, migrated behavioral tests, and wired declared fields/tabs; the Run preset menu still duplicated classification, comparison and lifecycle decisions.

## What Changes

- Make Run preset menu/transport adapters consume pure decisions for filtering, selection/Custom, save/overwrite, duplicate, rename, delete, reorder and reset.
- Preserve transport routes, captured revisions, record formats, failure timing and old-valid Headset host fields when copying records.
- Pin literal main-baseline lifecycle traces before changing the consumer, add pure effects/real-adapter tests and a Desktop menu-wiring regression, and document the actual boundary.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: extend the shared declaration requirement to the preset menu’s lifecycle decisions, preserving existing scenarios and compatibility.

## Impact

Production scope: `packages/control-panel/ui/features/apps/run-presets.js`, `ui/shared/models/run-preset-model.js` and adjacent model types; `ui/pages/app.js` only supplies checked registry/run-default observations and adapts compatibility calls. Tests cover literal baselines, pure effects, real adapters/storage and existing platform/Save preset wiring. `docs/development.md` describes actual consumers. No public API, dependencies, storage format, revision policy, launch guards or packaging changes.

**Person-approved delivery split:** this PR delivers outcome 1 only. Page snapshots, application, preference keys and default branches move to one follow-up PR; declaration-driven chips and obsolete-branch removal move to another. Synthetic extensibility/four-smoke CI work, Headset packaging and recorder remain excluded.
