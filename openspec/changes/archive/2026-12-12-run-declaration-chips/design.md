# Design

## Start here

**Base:** main `92eb7ffd` (PR 203), after foundation PR 191, fields/tabs PR 197 and preset lifecycle PR 200. Read the archived `run-declaration-values` and `run-declaration-presets` designs' start/remaining sections, then `run-declaration-ui`, `run-parameter-declaration` and `test/fixtures/run-model-baseline.ts`. See proposal.md for motivation.

**One outcome:** Desktop, Browser and Headset summary chips consume the checked declaration with main's literal behavior; obsolete chip policy is removed and the two reviewed page-value edge cases are fixed.

| Files under `packages/control-panel/` unless stated | Named seams / responsibility |
| --- | --- |
| `ui/pages/app.js` | First fix `autoCursorFor` and the ownership check in `applyRunValues`; then replace `runValueChips`, `runDisplayLabel` and `runSettingsField`'s legacy-only chip gate. Remove unused chip imports/factories/arrays, not launch guards. |
| `ui/shared/models/run-page-model.js`, `ui/shared/models/run-model.js`, adjacent `.d.ts` | Reuse `runView`, effective snapshots/value facts, `runOptionSources`, `runChipObservations` and `displayChipLabel`; add only missing pure composition/backend-value helpers. |
| `ui/shared/models/run-parameter-summary.js`, `ui/shared/models/run-preset-model.js` | Render observations with `runParameterTags`; reuse `presetValues`/checked entry for pre-read refusal rather than a second owner classifier. |
| `test/fixtures/run-model-baseline.ts`, `test/run-model-baseline.test.ts`, `test/run-page-adapters.test.ts` | Handwritten expected chips and execution of actual old/new page seams; regressions for both review findings. File-reading adapter tests stay outside the pure timed set. |
| `test/run-parameter-summary.test.ts`, `test/run-declaration-parity.test.ts`, `test/run-page-model.test.ts`, `test/run-preset-wiring-browser.test.ts` | Pure observation/composition parity and real page chip/label assertions; preserve existing platform and Save preset title/focus coverage. |
| `docs/development.md`, `docs/embedded-extensions.md`, `.github/workflows/ci.yml` | Update actual summary/preset/default wiring docs; retain Node tests, four control-panel shards, embedded and public-build lanes unchanged. |

**Done:** no per-platform chip factory/list or parameter-ID/platform-name exception in generic summary consumers; all three platforms render model labels in declaration order, literal cases pass before and after the switch, both edge-case regressions pass, and docs accurately state remaining launch safeguards.

## Context and goals / non-goals

Fields, lifecycle and page values are already model-driven. `runSettingsField` still builds chips only for legacy records, using a handwritten Headset branch and host chip array. The existing model already separates display option labels from summary labels. Keep transport, record formats, preference identities, field/modal layout, SettingsWriter timing and platform rollback ownership unchanged.

No declaration-only synthetic-packager extensibility suite, four-smoke command/CI wiring, Headset packaging/publishing, recorder, private edits, public API/dependency change or new production parameter. Those remain the final track slice or separately owned work. Existing Headset Run refusal, runtime preset locking, pending-save refusal and actual backend dispatch remain explicit.

## Decisions

### 1. Fix the two reviewed consumers first

- `autoCursorFor` must use model-resolved backend display/2D facts, not `currentRunValues`' legacy record fields: an owner-qualified host record is `{runPlatform, parameters}`. Cover Desktop display, external display, 2D and a declared host owner; use a narrow existing-declaration fixture, not the deferred extensibility suite. Do not equate an arbitrary plugin parameter named `flat` with the backend's projection.
- `applyRunValues` must resolve the checked entry and refuse a different owner's record with `presetValues` before calling `projectRunView` or otherwise reading/copying preferences. Extend the actual page-adapter refusal regression with legacy-only keys; assert exact error and no preference, manifest, writer, render or reload effects. Keep valid application order and guards intact.

### 2. Literal baseline before summary replacement

After those fixes, extend literal fixtures for all three platforms and execute main's actual `runValueChips`/`runDisplayLabel`/page summary seam before any summary production edit. Commit and push that passing proof separately, then keep the same expected answers after migration. Do not compute expectations from declarations/model results or a copied imitation of the old renderer.

Pin chip order, input order/empty labels, true/false/hidden switches, Headset model labels, unavailable Hands exclusion, selected-but-unavailable field wording, disabled providers, provider screen/mode labels, provider cache/loading/raw-ID fallback, monitor names/fallbacks and Dev server exclusion. Preserve `(unavailable)` where main renders it; do not reuse field labels to change chip text. In particular main's missing-provider chips use cached name or raw ID, whereas the unavailable field label has its suffix. `BASELINE_DISABLED_PROVIDER` remains intentional: field shows saved Fullscreen false, chips/snapshot/Custom count external display fullscreen. Never pass `displayUnavailable` into chip/value facts.

### 3. Declaration observations, IO-only label adapter

Use one checked owner-bound effective view for summaries, supplied surface facts and source labels. Render `runChipObservations` through `runParameterTags`; declaration order/visibility/summary metadata replaces lists and switches. Resolve source labels by declared source/projection, not hardcoded parameter IDs or platform names. Keep selected unavailable labels outside offered options without treating unavailable Hands as offered. `displayChipLabel` owns display text/remember decisions; page IO supplies monitor/provider/cache data and performs its existing guarded cache read/write effects. Do not substitute `runFieldViews` labels or live field values for main's snapshot-based chips.

Remove `runValueChips`, obsolete display-label policy, `CONTROLLER_MODEL_LABELS` import if unused and the legacy-only bypass after callers move. Audit generic Run/preset/summary seams for leftover factories, copied key arrays and platform checks; remove only obsolete consumer policy. Keep registry-required compatibility exports and explicit launch/backend safeguards. Update types with any helper changes; no new schema or validator.

## Targeted verification

Planning runs only pinned OpenSpec/body validation, name guard and diff checks. After approval, run applicable focused sets below; no full local suite.

| Area | Command / evidence |
| --- | --- |
| Baseline first and review regressions | `node --test packages/control-panel/test/run-page-adapters.test.ts packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-parameter-summary.test.ts packages/control-panel/test/run-declaration-parity.test.ts`; record passing old-renderer commit before switching and rerun unchanged expectations afterward. |
| Pure fast set | `pnpm --filter @xr-build/control-panel test:run-model`; keep the existing seven-file set IO-free, report actual counts/timing and do not enroll the deferred extension test. |
| Models / owner / API / storage | `node --test packages/control-panel/test/run-page-model.test.ts packages/control-panel/test/run-preset-model.test.ts packages/control-panel/test/run-model-boundary.test.ts packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/package-run-parity.test.ts packages/plugin-api/test/run-declaration.test.ts packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts` |
| Actual page / existing coverage | With explicit installed `XRB_TEST_BROWSER`, `node --test --test-concurrency=1 packages/control-panel/test/run-preset-wiring-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/preset-save-browser.test.ts packages/control-panel/test/run-declaration-context-browser.test.ts packages/control-panel/test/run-unavailable-display-browser.test.ts packages/control-panel/test/app-cursor-browser.test.ts`; assert actual chip/label rendering and cursor preview; wait for operation/server completion, not optimistic DOM alone. No retired assertions or skips counted as passes. |
| Types / names / boundaries / producer pin | `pnpm check:types`; `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`; no scanner exceptions or prerequisite-producer pin refresh. |
| Public-build fixtures | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`, with owned `XRB_TEST_ROOT` and `XRB_BUILD_GATE_REPORTS` per `docs/ci-build-gates.md`; fixture payloads are not native/device evidence. |
| Embedded boundaries | Applicable short-root checks from the preceding design: `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts`; record applicability/results or explicit gaps, not full recursive embedded tests. |
| Node tests job | Preserve `.github/workflows/ci.yml` Node tests, all four control-panel shards and embedded/public-build lanes; full integration remains CI, not a local full-suite requirement. |
| Publication | `delivery openspec validate run-declaration-chips --type change --strict --no-interactive`; `delivery check-body --body-file <task-output>/pr-body.md` (final mode at completion); `git diff --check`. |

Fixtures must create writable workspaces outside product sources or CI refuses them. Use the assigned crew task folder for scratch/proof/reports, with an owned short alias only if needed for Windows spawned-tool depth. Bind disposable loopback ports (prefer 0); never start dev panels on 5192–5195. Stop every owned disposable browser/server before reporting. Push small steps within the one outcome and report immediately after publication without waiting for CI or the bot.

## Risks / trade-offs and migration

- [Pure parity passes but page drops labels or picks the wrong facts] → actual old/new page-seam tests plus real-page chip assertions, including loading/unavailable/disabled distinctions.
- [Removal erases a backend safeguard or compatibility export] → scoped call-site audit and existing model/API/storage/browser regressions; no broad platform-check deletion.
- [A fallback label is accidentally improved rather than preserved] → literal per-consumer baselines take precedence over generic option labels.

No storage migration. Rollback reverts code, never presets, preferences or manifests. Synthetic extensibility and its four-smoke lane remain explicitly undelivered by this slice.

## Delivered / evidence

- `55351ff0` fixes both review follow-ups. Both new adapter regressions failed against the previous page, then passed with the fixes; the cursor observes backend model values even when a plugin declares a similarly named flag.
- `96c99dc8` is the separately pushed, passing old-renderer baseline: 123 targeted tests before any summary production edit. Literal fixtures include all three platforms, missing/cached/loading providers and monitors, disabled Fullscreen, hidden Hands, switches and Dev server. `5205b7c9` switches to the model while retaining those expected answers; the baseline suite now uses the real summary model instead of a transcript of old arrays.
- Actual seven-file browser coverage passed 13 tests, no skips. It asserts Desktop switch chips, owner-qualified model labels with Run/Build visibility, and distinct unavailable field/chip wording, retaining Browser/Headset and Save preset title/focus cases. An earlier cursor-only run failed once at the unchanged ring-preview no-tile assertion, then passed 2/2 on rerun and in the full targeted run.
- Main's PR 202 (`3574170c`) was merged conflict-free in `c728ef2c`; inspected app.js retains `publicationRunRequest`, its callers and the Build re-publish hint. After merge: 239 focused model/adapter/preset/API/publication tests and 8 publication/preset browser tests passed, zero skips.
- Unchanged seven-file pure fast set: 205 passed, 461.841 ms Node-reported duration after merge; page adapter/file-reading tests remain outside it. Types/names passed. Module boundaries and prerequisite-producer-pin passed 6 tests without exceptions or pin refresh.
- Public-build fixtures passed 17 tests; applicable embedded-boundary fixtures passed 22. Owned `XRB_TEST_ROOT` and build-report paths were outside product sources in the assigned task folder; no short alias was needed. Fixture payloads do not establish native/device acceptance.
- CI/Node shards/embedded/public-build lanes remain unchanged. No full local suite, native/device run or dev panel was started; disposable browser/server fixtures use cleanup. Remaining work is the explicitly separate declaration-only extensibility/four-smoke slice, not missing chip migration.
