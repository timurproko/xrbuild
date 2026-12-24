# Design

## Context

Summary chips come from the checked Run declaration: `runChipObservations` (`packages/control-panel/ui/shared/models/run-model.js`) turns effective values into observations and `runParameterTags` (`ui/shared/models/run-parameter-summary.js`) turns them into labels by control type. A multi-select with nothing selected showed its `emptyLabel` ("No input"); a false switch showed nothing; a display provider's chip was its screen name plus its declared mode, e.g. "Wall (3D)".

## Decisions

1. **Empty choices tag nothing.** `runParameterTags` drops the `emptyLabel` fallback, so any empty multi-select is silent, on every platform, with no per-platform branch.
2. **The off position of a mode switch is declared data.** A switch may declare `offLabel`; the summary shows it while the switch is visible and off. Only the Desktop and Browser `flat` switch declares it (3D). Fullscreen keeps no off chip: off is the absence of a choice, not another choice. Hard-coding 3D for the `flat` id was rejected because chips must follow the declaration, including for plugin platforms.
3. **The display chip names the screen only.** The provider's `displayMode` is that display's default, not what the run uses; the 2D/3D chip carries the mode. The Display selector's option labels keep the mode so a 3D display stays recognizable when choosing it.
4. **`emptyLabel` stays accepted, unused.** Plugin declarations written against version one must not become invalid, so validation still accepts it (multi-select only) but leaves it out of the checked copy and the types mark it deprecated. The built-in and bundled Headset declarations drop it.
5. **No cache migration.** The display-name cache (`panel.displayLabel.<id>`) is rewritten each time providers are present; an older "(3D)" entry can show only while providers load for the first time after the update.

## Verification

- `pnpm --filter @xr-build/control-panel test:run-model` and the page summary/adapter suites (`run-page-adapters`, `run-page-model`, `run-model-baseline`, `run-declarations`, `headset-run-presets`).
- `pnpm --filter @xr-build/plugin-api test` (validation and type conformance for `offLabel`).
- `pnpm --filter @xr-build/control-panel test:run-wiring` with an installed browser and external scratch, plus the browser suites that read Run chips.
- Each new expectation was run once against code with the guarded behavior broken (no off label, "No input" restored, mode suffix restored, validator check removed, type widened) and failed.

## Risks

- [Baseline chip literals change] They were pinned from the earlier renderer for refactor parity; this change re-types only the chip answers it intends to change and keeps every other baseline.
- [Stale cached display name] Transient until providers load; no stored data or presets change.
