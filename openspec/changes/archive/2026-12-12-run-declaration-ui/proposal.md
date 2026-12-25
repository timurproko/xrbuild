# Proposal

## Why

PR 191 delivered the Run declaration contract, registry/persistence and pure models, but the page still duplicates platform-specific fields, presets and chips. Finish the consumer migration so a packager can add a parameter by declaration alone without changing anything the person verified in PR 182.

## What Changes

- Render Run and Run dialog fields and feature-owned settings sections (Mouse, Hands, Debug, LEFT/RIGHT controllers) from the checked declaration and pure models; route platform presses, surface switches, Run pins, platform saves and slot order through the pure state reducers via thin effect adapters.
- Correct the rebase receipt type before page wiring. This pull request delivers the first outcome only: the generic preset lifecycle, defaults and chips, and the declaration-only extension demonstration with the four-smoke command, follow in two separate pull requests (see design.md). Browser-to-unit test migration and Headset packaging policy remain separately owned.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `platform-targets`: extend the shared declaration requirement to page Run/dialog fields, feature settings sections and optimistic platform saves, with exact existing behavior preservation.

## Impact

Primary code: `packages/control-panel/ui/pages/app.js`, `platform-declarations.js`, new `run-page-model.js` and `platform-adapters.js` with their declarations, `platform-state.d.ts`, `run-model.js`, and the served registry owners in `src/panel.ts`/`src/run-declarations.ts`. The public Headset declaration supplies its feature conditions; its packaging implementation is out of scope. Additive public declaration API 1.5 / API major 1 and existing stored formats stay intact.

Coverage: new page-model, adapter and type tests; minimal repointing of existing source-text pins and Headset browser fixtures; current development documentation. No new dependency, production parameter, visual/wording change, hardware requirement or private source change.
