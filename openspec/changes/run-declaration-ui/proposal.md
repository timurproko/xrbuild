# Proposal

## Why

PR 191 delivered the Run declaration contract, registry/persistence and pure models, but the page still duplicates platform-specific fields, presets and chips. Finish the consumer migration so a packager can add a parameter by declaration alone without changing anything the person verified in PR 182.

## What Changes

- Render Run and Save preset fields and feature-owned settings tabs from the checked declaration/models; route field, platform, surface and save events through the pure state models.
- Use the generic preset lifecycle, defaults, equality, selection keys and summary models instead of copied per-platform lists and branches.
- Demonstrate a synthetic public packager's new switch and dropdown through pure coverage and one real browser persistence smoke; add the bounded four-smoke command to the existing browser-capable CI job.
- Correct the rebase receipt type before page wiring and explicitly supersede historical foundation-plan claims. Browser-to-unit test migration and Headset packaging policy remain separately owned.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: extend the shared declaration requirement to page fields, feature tabs and preset consumers, with declaration-only parameter extensibility and exact existing behavior preservation.

## Impact

Primary code: `packages/control-panel/ui/app.js`, `run-presets.js`, `platform-declarations.js`, the pure Run/preset/platform/save modules and adjacent declarations; checked registry serialization in `src/panel.ts`/`src/run-declarations.ts` where needed. The public Headset declaration supplies its feature conditions; its packaging implementation is out of scope. Additive public declaration API 1.5 / API major 1 and existing stored formats stay intact.

Coverage/configuration: two new extension tests, narrowly scoped adapter/type regressions, the fast model script and four-smoke script, `.github/workflows/ci.yml`, and current development/extension documentation. Existing browser assertion migration belongs to the parallel test-only change, not this change. No new dependency, production parameter, visual/wording change, hardware requirement or private source change.
