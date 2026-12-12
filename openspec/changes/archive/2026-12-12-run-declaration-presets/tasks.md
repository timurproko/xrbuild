# Tasks

## 1. Preset menu and transport delegate lifecycle decisions to the pure model

- [x] 1.1 Before editing `run-presets.js`, add literal main-baseline lifecycle/operation cases covering select/Custom, save/overwrite, duplicate, rename, delete-last/in-use, reset and mixed-platform reorder; pass the baseline tests against the old consumer first.
- [x] 1.2 Replace shape-derived filtering/comparisons and operation decisions with `run-preset-model.js` results, retaining transport/menu behavior and model-delegating compatibility exports; pass fast lifecycle tests, proposed `run-preset-adapters.test.ts` effect/error traces and real `run-presets-state.test.ts` revision/storage compatibility cases.
- [x] 1.3 Document the menu adapter/model boundary in `docs/development.md` and pass the affected baseline/model/boundary tests plus `pnpm check:types`; no renderer-owned preset defaults, fixed keys or platform classification remain in the adapter.
