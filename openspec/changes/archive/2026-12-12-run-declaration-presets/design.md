# Design

## Start here

**Base:** main `6b821ccd` includes foundation PR 191, behavioral-test migration PR 196 and fields/tabs/adapters PR 197. **Person-approved delivery change:** PR 200 now delivers only outcome 1 (preset menu lifecycle), implemented at `77e7d1b3`; page values/defaults and chips become two follow-up PRs. No outcome-2 implementation was started before the split. See proposal.md for the person's goal.

**Target reconciliation:** the finalization run on `9d137fd0` refused a changed spec base, so main `a97f8fb2` (PRs 194 and 192) was merged explicitly. The current `platform-targets` spec retains the upstream Headset Embed exception and published-immersive/publication requirements. This delta still modifies only `Shared platform Run declaration`, whose existing text/scenarios were unchanged by those PRs; all four scenarios remain intact. No delta rewrite or policy override is needed. The merge was conflict-free, including the automatic `ui/pages/app.js` merge; no production file was edited manually during reconciliation.

Read these exact seams (paths under `packages/control-panel/` unless stated):

| Files | Functions / facts to read |
| --- | --- |
| `test/fixtures/run-model-baseline.ts`, `test/run-model-baseline.test.ts` | Literal fields, records, keys, resets, comparisons, chips, `BASELINE_DISABLED_PROVIDER`, lifecycle rows and old Headset copy/order cases. |
| `ui/features/apps/run-presets.js`, `ui/features/shell/preset-menu.js` | `runPresetStore`, `mountRunPresets`, compatibility exports; `mountPresetMenu`, `openSave`, `refreshRead`, `perform`. The shared DOM menu remains unchanged. |
| `ui/shared/models/run-preset-model.js`, adjacent `.d.ts` | `presetMenuView`, `runPresetOperation`, `runPresetCompletion`, `presetRecordContext`, `runRecordKind`, `runRecordValues`, `duplicateRecord`, `selectedPresetKey`, `applyPresetValues`, `resetValues`. |
| `ui/pages/app.js`, `ui/shared/models/run-page-model.js` | `panelRunRegistry`, `projectRunView`, `runFacts`, `runPreferences`, `runPresetOptions`; `pageRunRegistry`, `runView`. Current page decisions remain as listed below. |
| `src/run-presets-state.ts`, `src/panel.ts` | Existing declaration-driven admission, preset routes, owner/revision/atomic-storage compatibility and Build/Export consumption. No new validator. |
| `docs/development.md`, `docs/embedded-extensions.md`, `.github/workflows/ci.yml` | Module boundaries / Fast Run tests, Platform Run declarations, unchanged Node shards and prerequisite/public-build/embedded lanes. |

**Done criterion:** the preset menu/transport adapter contains no platform classification, fixed parameter lists or reset defaults. Pure model effects determine every lifecycle operation; literal/adapter/storage/page tests preserve routes, revisions, selected/Custom behavior and cross-platform order.

## What this PR delivered / what remains

### Delivered here — outcome 1

- `run-presets.js` renders `presetMenuView` and executes choose/apply/request/cache effects from `run-preset-model.js`; the checked registry owns filtering, comparison, copies, reset and mixed-platform order. IDs/revisions and IO remain supplied by callers.
- `sameRunValues`, `runPresetKind`, `runValues` remain importable as model-delegating wrappers requiring the checked registry. Their page/test callers now supply it; the page also supplies `runDefaults` to the menu. No new declaration or public API.
- Handwritten lifecycle cases passed against the actual old adapter before production edits (`c743bad9`). The same cases pass against the new consumer. `run-preset-adapters.test.ts` replaces only the menu import boundary, keeping real adapter callbacks; it reads files outside the pure timed set. Pure effects live in `run-preset-model.test.ts`.
- New `run-preset-wiring-browser.test.ts` checks actual Desktop menu select/delete-to-Custom/reset. Existing Browser, Headset and Save preset title/focus cases remain intact. Development docs describe the actual, still-partial page migration.

**Traps found; carry them forward:**
- Duplicate must preserve ignored host constants of an old-valid Headset record. Reading/comparing them is not permission to normalize them away when copying. Literal `BASELINE_HEADSET_COPY` pins this.
- A stale menu can select the previous platform's record: keep choose-before-apply timing, then let the existing page application boundary refuse a different selected owner. Save chooses only after a successful request; failed requests do not update the cache.
- Real browser tests must select the intended user project explicitly and wait for menu-operation completion, not just optimistic DOM values, before another click or a server assertion. A disabled button is not a completed click.
- `runPresetOptions` still contains old `compatible`/`defaults` callbacks, now unused by the adapter. Remove these with outcome 2, along with the page's actual snapshot/application/key decisions. `mountRunPresets` accepts direct model `context()` as well as a record-shaped compatibility bridge.
- Do not shadow adapter names. Pass `surface` explicitly, render model-computed labels, and retain queued press/rebase rollback ownership in the existing platform adapter.
- Keep `displayUnavailable` field-only: fields show saved Fullscreen false for an unavailable external provider; snapshots/chips/Custom still count fullscreen. Missing Fullscreen preference falls back to `plugins.desktop.fullscreen`; explicit false wins. Preserve exact suffixes/legacy aliases, hidden Hands, set equality, unavailable wording and Dev server exclusion.

### Follow-up PR A — outcome 2: page snapshots, application, keys and defaults

Remaining tasks verbatim from the approved original plan:

- [ ] 2.1 Before replacing page consumers, add literal baselines for exact suffixes/legacy aliases, hidden Hands, absent/default/forced-fullscreen equality, resets and failure timing; keep `BASELINE_DISABLED_PROVIDER` green without snapshot/chip/Custom access to `displayUnavailable`.
- [ ] 2.2 Replace `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset` and copied reset/default branches with model snapshots/patches and IO-only adapters, updating Run/dialog/Build/Export callers; pass focused page-model, preset-model, storage, package-parity and SettingsWriter tests.
- [ ] 2.3 Add actual page-wiring regressions in proposed `run-preset-wiring-browser.test.ts` for list separation, apply/reset/Custom, supplied surface facts and optimistic failure/queued-press rollback; pass them with an installed browser plus adapter traces, check adapter-name shadowing, and document the new page consumer in development docs.

The proposed browser file now exists from outcome 1; extend it rather than creating a duplicate. Read the actual remaining `ui/pages/app.js` seams by the names above, plus `chooseRunPreset`, `runSettingsField`, `openRunAdjust`, `appRunOption`, `setAppRunOption`, and `SettingsWriter.enqueue`/`overlay`. Reuse `selectedPresetKey`, `selectedRunPreset`, `presetRecord`, `presetValues`, `applyPresetValues`, `resetValues` and owner-bound `runView`; do not recreate a platform codec. Keep exact preference alias behavior and per-consumer field/value facts. Reuse existing generation-bound save/platform effects rather than inventing another queue.

### Follow-up PR B — outcome 3: declaration-driven chips and obsolete-branch removal

Remaining tasks verbatim from the approved original plan:

- [ ] 3.1 Before replacing summary consumers, extend literal chip baselines for all platforms, selected-but-unavailable wording, cached/loading labels, boolean visibility/order and Dev server exclusion; pass summary/parity tests against old and new consumers.
- [ ] 3.2 Render model observations through `run-parameter-summary.js`, remove obsolete factories, chip arrays and parameter-key/platform-name exceptions from generic consumers, and assert actual model labels in the page; pass fast summary/parity/model/API sets and targeted platform/Save preset title/focus browser cases without retiring existing coverage.
- [ ] 3.3 Update extension/development docs to describe actual preset/default/chip wiring and remaining launch guards; execute the design's applicable types, names, module-boundary, prerequisite-producer-pin, public-build and short-root embedded-boundary checks, preserve Node/shard lanes, record results/gaps, pass pinned OpenSpec/body validation, and stop all owned disposable processes. Synthetic extensibility and the four-smoke lane remain outside this change.

Read `runValueChips`, `runDisplayLabel`, `runSettingsField` in `ui/pages/app.js`; use `runChipObservations`/`displayChipLabel` in `ui/shared/models/run-model.js` through `runParameterTags` in `ui/shared/models/run-parameter-summary.js`. Keep provider-name cache/loading fallback, literal chip text/order and visible-true-only switch labels. No generic parameter-ID/platform-name checks or fixed chip arrays. Backend launch guards stay explicit. Synthetic-packager extensibility and the four-smoke lane remain a later separate slice, not either follow-up's implementation here.

## Decisions and boundaries

Reuse shipped checked declarations and pure codecs, not a second schema or stricter validator. Transport routes/revisions/errors and shared menu DOM/focus behavior remain unchanged. Preserve current choice timing and no destructive writes on read. Old-valid/unavailable records remain governed by existing real-store admission and ownership.

This PR does not migrate page snapshots, application, preset keys or summary chips. It changes no production field, packaging policy, recorder, private plugin, dependency, public API or CI lane. Unsupported Headset Run, runtime preset locking and pending-save refusal remain existing launch guards.

## Targeted verification

- `pnpm --filter @xr-build/control-panel test:run-model` — seven-file pure set, 205 cases at outcome-1 handoff; no server/file IO. New effect tests are inside the existing model suite.
- `node --test packages/control-panel/test/run-preset-adapters.test.ts packages/control-panel/test/run-preset-model.test.ts packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-model-boundary.test.ts` — 54 passed at handoff.
- `node --test packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/run-declarations.test.ts` — 17 passed at handoff, including real storage/revision/HTTP compatibility.
- With explicit installed `XRB_TEST_BROWSER`, `node --test --test-concurrency=1 packages/control-panel/test/run-preset-wiring-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/preset-save-browser.test.ts` — 5 passed, no skips. Extend page/context/rollback tests in the relevant follow-up; do not retire existing coverage.
- `pnpm check:types`; `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`. No producer-pin refresh or boundary exceptions.
- `delivery openspec validate run-declaration-presets --type change --strict --no-interactive`; `delivery check-body --body-file .artifacts/pr-body.md --final`; `git diff --check`.

Broader public-build fixtures, embedded-boundary fixtures and Node shards remain unchanged CI coverage, not native/device evidence or a full local-suite requirement for this narrowed adapter change. Their applicable focused commands remain in `docs/ci-build-gates.md` and the preceding `../archive/2026-12-12-run-declaration-ui/design.md` verification table for follow-up 3.3. Use short owned `XRB_TEST_ROOT` for spawned-tool fixtures. Disposable browser/storage scratch stays in the assigned crew task output folder outside the checkout; bind disposable loopback ports (prefer 0), never dev-panel ports 5192–5195, and stop all owned processes before reporting.

## Risks / Migration

Literal-before-consumer tests, explicit adapter traces and real page checks mitigate pure-tests-green/page-wiring-wrong regressions. Registry-required compatibility wrappers prevent inventing owners. No data migration: rollback reverts code, never presets/preferences. Page-default/chip duplication is explicitly retained only for the two scoped follow-ups above, not claimed solved by this PR.
