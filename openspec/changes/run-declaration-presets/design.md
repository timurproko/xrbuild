# Design

## Start here

**Base:** main `6b821ccd` includes foundation PR 191, behavioral-test migration PR 196 and fields/tabs/adapters PR 197. This is only follow-up A from `../archive/2026-12-12-run-declaration-ui/design.md`, not its synthetic-packager/four-smoke follow-up B. See proposal.md for the person's goal.

Read these exact seams before implementation (paths under `packages/control-panel/` unless stated):

| Files | Functions / facts to read |
| --- | --- |
| `test/fixtures/run-model-baseline.ts`, `test/run-model-baseline.test.ts` | Literal fields, records, keys, resets, comparisons, chips and `BASELINE_DISABLED_PROVIDER`; legacy exports must remain importable or be coordinated without weakening coverage. |
| `ui/run-presets.js`, `ui/preset-menu.js` | `sameRunValues`, `runPresetKind`, `runValues`, `runPresetStore`, `mountRunPresets`; `mountPresetMenu`, `openSave`, `refreshRead`, `perform`. |
| `ui/run-preset-model.js`, adjacent `.d.ts` | `platformPresets`, `presetMenuView`, `selectedRunPreset`, `selectedPresetKey`, `presetRecord`, `presetValues`, `duplicateRecord`, `applyPresetValues`, `resetValues`, `reorderedPresetIds` and existing generic name/read decisions. |
| `ui/app.js` | `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset`, `chooseRunPreset`, `runSettingsField`, `openRunAdjust`, `runValueChips`, `runDisplayLabel`, `appRunOption`, `setAppRunOption` and every reset/default call site. |
| `ui/run-page-model.js`, `ui/run-model.js`, `ui/run-parameter-summary.js` | `pageRunRegistry`, `runView`, `runOptionSources`; `runSnapshot`, `runChipObservations`, `displayChipLabel`; `runParameterTags`. Check page observations include `surface` and separate field-only facts. |
| `ui/platform-adapters.js`, `ui/settings-writer.js` | `createPlatformAdapters`, generation-bound completion/rollback, `SettingsWriter.enqueue`/`overlay`; preserve existing queues rather than reimplementing them. |
| `src/run-presets-state.ts`, `src/panel.ts`, `test/run-presets-state.test.ts` | Existing declaration-driven admission, preset routes, owner/revision/atomic-storage compatibility and Build/Export consumption. No new validator. |
| `docs/development.md`, `docs/embedded-extensions.md`, `.github/workflows/ci.yml` | Module boundaries / Fast Run tests, Platform Run declarations, Node shards and prerequisite/public-build/embedded lanes. |

**Outcomes and done criteria (same order as tasks/PR):**
1. Preset transport/menu uses pure lifecycle decisions for every operation; literal operation traces and adapter tests preserve endpoints, revisions, selected/Custom behavior and cross-platform order.
2. Page snapshots, application, keys and reset/defaults use checked-owner models; exact aliases/suffixes, hidden Hands, effective equality and optimistic failure behavior remain green in pure, adapter, storage and page tests.
3. Page chips use declaration observations; obsolete factories/lists/parameter and platform exceptions are gone from generic consumers, literal labels/order and Save preset focus/title remain green, and docs describe the actual wiring.

## Context

The server already consumes checked declarations. `run-presets.js` still infers kinds from record shape, compares fixed keys and hand-builds operation payloads; `app.js` still copies platform values/defaults and chip arrays. Reuse the shipped models instead of adding a second schema or a stricter codec. Existing launch-only guards (unsupported Headset Run, runtime preset lock, pending-save error refusal) are not generic parameter logic and remain explicit.

## Goals / Non-Goals

**Goal:** move decisions, not behavior. Desktop, Browser and Headset retain exactly main's wording, formatting, storage and menu interactions; renderer/transport only observe, draw and execute effects.

**Non-goals:** new production fields, public API/dependency changes, synthetic-packager extensibility/removal-sensitivity tests, four-smoke command/CI additions, browser-suite retirement, Headset packaging, recorder, private plugins, devices or native build proof. Existing browser migration is already on main; do not claim new migration coverage or delete its assertions.

## Decisions

1. **Model-owned lifecycle, thin adapters.** `mountRunPresets` supplies a checked registry/entry and current snapshot to `presetMenuView`; pure operations determine select/apply, save/overwrite/duplicate values, reset and platform-local reorder. Add missing operation-to-effect decisions to `run-preset-model.js` with accurate types and fast tests, not to the menu. Preserve transport routes/revisions/error strings and existing choice timing on failure. Generic name/read decisions may be reused narrowly by the shared menu; no unrelated menu redesign. Keep `sameRunValues`, `runPresetKind`, `runValues` importable as model-delegating compatibility wrappers where existing tests/callers need them; no built-in shape/key logic in those wrappers. Reject retaining the old callbacks as disguised per-platform adapters.
2. **One observed owner-bound view.** Use `pageRunRegistry`/`runView` to observe manifest, existing preference adapter, run defaults, availability and surface once. Derive records, selected keys, application patches and reset values from the entry; callbacks may handle IO only. Replace the named page helpers or leave only decision-free adapter wrappers, updating all callers including Build/Export and dialog. Apply manifest patches through existing SettingsWriter and preference results through existing immediate preference IO, preserving render/no-render/focus semantics and rollback. Preserve missing/unavailable-owner behavior; never invent an owner or write `plugins.undefined`.
3. **Declared observations for chips.** Pass `runChipObservations` into `runParameterTags`; use registered label sources and `displayChipLabel` cache read/remember effects rather than a copied display/inputs/switch array. Render the model's label instead of dropping it. No parameter-ID or platform-name checks in generic summary/default/preset consumers. Compatibility metadata remains in declarations/model bindings; actual backend dispatch guards stay at their boundary.
4. **Literal before/after coverage.** Before each consumer edit, append handwritten cases captured from main's actual functions to `test/fixtures/run-model-baseline.ts` and assert them against that consumer, then against its replacement. Never compute expected answers from the declaration/model under test. Extend focused model/parity tests and add proposed `test/run-preset-adapters.test.ts` for effect traces and `test/run-preset-wiring-browser.test.ts` for actual page seams; reuse existing platform smokes and `preset-save-browser.test.ts` without retiring coverage. The new wiring regression uses existing platform declarations, not the next PR's synthetic platform.

### Compatibility and review invariants

- Separate Desktop/Browser/Headset lists and exact selected-preset suffixes; retain legacy preference aliases and no-write-on-read. Old-valid Headset host fields and unavailable-owner records must still survive real storage operations, with identical refusal text/revisions.
- Multi-select equality is set-based; absent/default/forced-fullscreen equivalence stays intact. Hidden unavailable Hands remains saved but is absent from offered inputs, chips, run payload and presets. Browser never overwrites the retained host display.
- `displayUnavailable` reaches field evaluation only, never snapshot/chip/Custom facts: with an unavailable external provider and saved Fullscreen false the switch stays false, while the snapshot/chips count fullscreen. Missing Fullscreen preference still falls back to `plugins.desktop.fullscreen`; explicit false wins. Reset uses declared reset defaults/runDefaults, not arbitrary manifest fallbacks.
- Chips retain exact text/order, selected label/cache fallback and per-consumer `(unavailable)` wording; switches emit only their label while visible and on. Dev server is absent from save/load/compare/reset/chips and never makes Custom.
- Preserve Save preset title, empty new name, initial focus, trimmed-name guard, and Rename/Duplicate initial values. Deleting the selected or last preset keeps current values as Custom; mixed-platform reorder leaves other records in place.
- Add adapter/page regressions for save failure, optimistic rollback and cross-surface queued platform presses; a press during rebase cannot lose rollback or settle under an older receipt. Avoid adapter-name shadowing, explicitly supply `surface`, and assert model labels in actual DOM, not merely in pure outputs.

## Targeted verification

Planning runs only pinned OpenSpec/body validation, name guard and diff checks; no implementation acceptance is claimed. After approval, run only relevant targeted commands below, recording results/gaps rather than running the full local suite:

| Area | Commands / scope |
| --- | --- |
| Fast models | `pnpm --filter @xr-build/control-panel test:run-model` (keep the seven-file pure set; the extension suite belongs to the next PR). |
| Baseline/page/adapter | `node --test packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-model-boundary.test.ts packages/control-panel/test/run-page-model.test.ts packages/control-panel/test/run-preset-adapters.test.ts packages/control-panel/test/platform-adapters.test.ts` (new adapter file is proposed, not already present). |
| Storage/launch/save seams | `node --test packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/package-run-parity.test.ts packages/control-panel/test/settings-writer.test.ts packages/control-panel/test/settings-writer-rollback.test.ts`; add affected owner/API cases only. |
| Page wiring | With explicit installed `XRB_TEST_BROWSER`, `node --test --test-concurrency=1 packages/control-panel/test/run-preset-wiring-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/preset-save-browser.test.ts packages/control-panel/test/run-declaration-context-browser.test.ts`. Cover Run/dialog/list/chips, surface and rollback; skips are not passes. |
| Public API/types | `pnpm check:types`; `node --test packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts packages/plugin-api/test/run-declaration.test.ts`. |
| CI-critical names/boundaries/pin | `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`. Do not refresh producer pins or add boundary exceptions. |
| Public-build fixtures | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`, with owned `XRB_TEST_ROOT` and `XRB_BUILD_GATE_REPORTS`. Fixture payloads do not establish native build success. |
| Embedded boundaries | `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts`, with a short owned `XRB_TEST_ROOT` to avoid deep spawned-tool paths. |
| Node job | Preserve `.github/workflows/ci.yml` Node tests job, four control-panel shards, embedded boundaries and prerequisite/public-build lanes unchanged; affected tests run locally, full recursive integration stays in CI. |
| Plan/final validation | `delivery openspec validate run-declaration-presets --type change --strict --no-interactive`; `delivery check-body --body-file .artifacts/pr-body.md` (final mode at implementation completion); `git diff --check`. |

Disposable fixture/browser scratch and proof go in the assigned crew task output folder outside the checkout; if a short path is needed, use a task-owned short alias of that folder and record it. Bind disposable loopback ports (prefer 0), never dev-panel ports 5192–5195. Start no development panel; stop every owned browser/server before reporting.

## Risks / Trade-offs

- [Fast models green but page still branches] → baseline-before-consumer tests, explicit seam removal and real page assertions for context/labels/focus/rollback.
- [Compatibility wrappers retain hardcoding] → wrappers delegate only; compare old-valid records and real store revisions without weakening validation.
- [Async completions restore the wrong surface/project] → reuse generation-bound adapters and test queued press/rebase/failure traces and page rollback.
- [Windows path length or absent browser obscures acceptance] → short owned scratch, installed-browser opt-in, honest failures/skips; no pin/fixture weakening.

## Migration Plan

No data migration or writes on read. Publish only this plan now; implementation starts after approval and replaces consumers outcome by outcome with literal regressions first. Rollback reverts code, never presets/preferences. The synthetic extensibility and bounded four-smoke work remains a separate next PR.
