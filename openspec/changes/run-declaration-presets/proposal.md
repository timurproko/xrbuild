# Proposal

## Why

The person’s goal is “the run presets functionality is a shared contract, so we do not hardcode it for every platform … if an additional parameter is added to a platform it is supported by the preset system automatically.” PRs 191, 196 and 197 supplied the models, migrated behavioral tests, and wired declared fields/tabs; preset lifecycle, defaults and chips still duplicate those decisions in the page.

## What Changes

- Make Run preset menu/transport adapters consume pure preset decisions for filtering, selection/Custom, save/overwrite, duplicate, rename, delete, reorder and reset.
- Replace page snapshot, apply, preset-key/selection and default branches with owner-bound model results for Desktop, Browser and Headset.
- Render summary observations from the declaration, remove obsolete parameter/platform lists and document the actual consumers.
- Add literal main-baseline cases before replacing each consumer, fast adapter tests and focused page-wiring regressions; preserve every verified behavior and word.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: extend the shared declaration requirement to the page’s preset lifecycle, defaults and summary consumers, preserving its existing scenarios and compatibility.

## Impact

Primary production scope: `packages/control-panel/ui/run-presets.js`, `ui/app.js`, `ui/run-preset-model.js`, `ui/run-page-model.js`, `ui/run-parameter-summary.js` and adjacent model types as needed. Tests cover baseline/model/parity, adapter effects, real preset storage and page seams; documentation changes are limited to development and extension contracts. Existing public API, store format, revisions and launch guards stay unchanged. No dependencies, packaging policy, recorder, synthetic-packager extensibility suite or four-smoke CI lane are introduced; those remain separate work.
