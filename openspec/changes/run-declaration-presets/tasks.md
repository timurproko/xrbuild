# Tasks

## 1. Preset menu and transport delegate lifecycle decisions to the pure model

- [x] 1.1 Before editing `run-presets.js`, add literal main-baseline lifecycle/operation cases covering select/Custom, save/overwrite, duplicate, rename, delete-last/in-use, reset and mixed-platform reorder; pass the baseline tests against the old consumer first.
- [x] 1.2 Replace shape-derived filtering/comparisons and operation decisions with `run-preset-model.js` results, retaining transport/menu behavior and model-delegating compatibility exports; pass fast lifecycle tests, proposed `run-preset-adapters.test.ts` effect/error traces and real `run-presets-state.test.ts` revision/storage compatibility cases.
- [x] 1.3 Document the menu adapter/model boundary in `docs/development.md` and pass the affected baseline/model/boundary tests plus `pnpm check:types`; no renderer-owned preset defaults, fixed keys or platform classification remain in the adapter.

## 2. Page snapshots, application, keys and defaults use checked-owner models

- [ ] 2.1 Before replacing page consumers, add literal baselines for exact suffixes/legacy aliases, hidden Hands, absent/default/forced-fullscreen equality, resets and failure timing; keep `BASELINE_DISABLED_PROVIDER` green without snapshot/chip/Custom access to `displayUnavailable`.
- [ ] 2.2 Replace `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset` and copied reset/default branches with model snapshots/patches and IO-only adapters, updating Run/dialog/Build/Export callers; pass focused page-model, preset-model, storage, package-parity and SettingsWriter tests.
- [ ] 2.3 Add actual page-wiring regressions in proposed `run-preset-wiring-browser.test.ts` for list separation, apply/reset/Custom, supplied surface facts and optimistic failure/queued-press rollback; pass them with an installed browser plus adapter traces, check adapter-name shadowing, and document the new page consumer in development docs.

## 3. Declaration observations drive summary chips and obsolete branches are removed

- [ ] 3.1 Before replacing summary consumers, extend literal chip baselines for all platforms, selected-but-unavailable wording, cached/loading labels, boolean visibility/order and Dev server exclusion; pass summary/parity tests against old and new consumers.
- [ ] 3.2 Render model observations through `run-parameter-summary.js`, remove obsolete factories, chip arrays and parameter-key/platform-name exceptions from generic consumers, and assert actual model labels in the page; pass fast summary/parity/model/API sets and targeted platform/Save preset title/focus browser cases without retiring existing coverage.
- [ ] 3.3 Update extension/development docs to describe actual preset/default/chip wiring and remaining launch guards; execute the design's applicable types, names, module-boundary, prerequisite-producer-pin, public-build and short-root embedded-boundary checks, preserve Node/shard lanes, record results/gaps, pass pinned OpenSpec/body validation, and stop all owned disposable processes. Synthetic extensibility and the four-smoke lane remain outside this change.
