# Design

## Start here

**Current truth.** PR 182 is on main (`a8d02cf3`). PR 191 is also on main (`14e108fc`): it delivered only the public declaration, checked registry/bindings/server persistence and pure Run/preset/platform/save models. The page still uses the old branches. This new change covers the old outcomes 4–6 in three outcomes, not six checkpoints in one PR. The foundation's seven-file fast set was last reviewed at **99 cases**, not the archived 83; measure the actual set again after implementation. Archived statements about a PR-182 hold, one six-checkpoint PR and 83 current cases are historical/superseded, not prerequisites or evidence here.

**Goal in the person's words:** “the run presets functionality is a shared contract, so we do not hardcode it for every platform … if an additional parameter is added to a platform it is supported by the preset system automatically”. Behavior stays exactly as on main, including wording and the literal fixtures in `packages/control-panel/test/fixtures/run-model-baseline.ts`.

**Branch reconciliation.** The parked `1d731a1f` was inspected and main merged in `05130c23`. Its partial runtime migration is preserved in history, not enabled in this plan: production files match main. Reuse its generic widget mapping, supplied option sources, built-in entry sharing and server-owned registry identity ideas only after checking them against final models. Do not replay the whole commit: it leaves legacy preset/chip branches, reconstructs capabilities in the page, manually retains unavailable multi-select values and lacks adapter regressions. It also predates the rebase receipt/owner fixes. Finish the type correction before page wiring, not as a later cleanup.

**Scope now:** outcome 1 only; see "What this PR delivered / what remains" below. **Read next:** proposal/tasks and the delta here; the foundation archive `openspec/changes/archive/2026-12-12-run-parameter-declaration/design.md` Start here/review lessons and tasks; `docs/development.md` Module boundaries/Fast Run tests; `docs/embedded-extensions.md` Published API/Platform Run declarations. This plan is self-sufficient for the implementation decisions below.

## What this PR delivered / what remains

**Delivery change by the person:** merge per outcome. This pull request (197) delivers outcome 1 only; outcomes 2 and 3 move to two follow-up pull requests, one each, written as their own OpenSpec changes. The hard rule carries over unchanged: nothing the person verified in PR 182 may change, including wording.

**Delivered here (outcome 1):**
- `ui/shared/models/platform-state.d.ts`: `PlatformWrite` is a discriminated normal/rebase union carrying `carried` receipts, with a strict type fixture (`test/fixtures/platform-write-types.ts`, `test/platform-state-types.test.ts`).
- `ui/shared/models/run-page-model.js` (pure): the page's registry from served owners (`platformRunOwners` from `src/panel.ts`), the view (entry, facts, stored/values/effective snapshot), option sources, DOM naming per field, field views, parameter edits (manifest patch or preference) and their effects, and feature sections (`runSettingsFeatures`). `ui/pages/app.js` draws Run and Run dialog fields with one renderer (`runParameterHtml`) and routes edits through `editRunParameter`; the old Display, Input, Headset and switch factories are removed. Desktop/Browser Display and Input declare the running lock ("Stop the app to change this"); MOUSE and DEBUG declare the app-only (`testProject`) condition.
- `ui/shared/models/platform-adapters.js`: `createPlatformAdapters(io)` performs the selection, save and order reducers' effects through page IO, with completions bound to the generation that started them. `ui/pages/app.js` no longer owns press/queue/pin/order state.
- Settings feature sections (MOUSE, HANDS, DEBUG, LEFT/RIGHT controllers) come from `runSettingsFeatures` with the platform's served capabilities; the remembered tab follows `settingsTabSelection`.

**Lessons so far (for the follow-ups):**
- A forced re-render loses focus (`renderProjectHero` replaces the DOM); keep each consumer's render/no-render effect exactly (`runEditEffects` encodes it).
- Browser fixtures that fake a Headset packager must pass the public Headset declaration (`test/fixtures/headset-run-declaration.ts`): the page draws Headset fields and tabs only from a declaration. A missing Headset plugin shows none (accepted "missing owner").
- Many non-browser tests pin `ui/pages/app.js` source text. Repoint them to where the same decision now lives (declaration, model, adapter) and keep their messages; never drop them.
- `headset-inputs-browser.test.ts` waits for `#act-headset-hands`, which main does not render either; it belongs to the browser-migration owner.
- `platform-switch-browser.test.ts` failed once in a five-file sequential run and passed 3/3 alone; watch it.
- `test/run-model-baseline.test.ts` imports `runPresetKind`, `runValues`, `sameRunValues` (`ui/features/apps/run-presets.js`) and `headsetRunValues`, `CONTROLLER_MODEL_LABELS` (`ui/shared/models/headset-inputs.js`): follow-up A must keep them importable or coordinate.
- Still in `ui/pages/app.js` for follow-up A: `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset`, `runValueChips`, `runDisplayLabel` and the reset branches.

**Remaining tasks, verbatim from the original plan:**

#### Follow-up PR A — 2. Generic preset lifecycle, defaults and summary chips

- [ ] 2.1 Replace `ui/features/apps/run-presets.js` shape-derived kinds/fixed comparisons with model-driven filtering, selected/Custom, save/overwrite/duplicate/rename/delete/reorder/reset decisions while retaining transport/menu behavior; pass focused lifecycle models and real `run-presets-state.test.ts` storage/revision compatibility cases.
- [ ] 2.2 Replace `ui/pages/app.js` current/apply/preset-option/key/default decisions with owner-bound snapshots and preset model patches; pass exact preference suffix/legacy alias, hidden unavailable Hands, set equality, default/forced-fullscreen and optimistic failure cases, keeping `displayUnavailable` out of snapshot/chip/Custom facts as pinned by the baseline.
- [ ] 2.3 Replace chip/reset lists with declaration observations through `run-parameter-summary.js` and remove obsolete factories, key arrays and generic parameter/platform-name exceptions; pass summary/parity/model/API sets and Save preset title/focus wiring, and update extension/development docs to describe actual consumers without claiming the separately owned browser migration is done.

#### Follow-up PR B — 3. Declaration-only extensibility and bounded four-smoke wiring

- [ ] 3.1 Add `run-declaration-extension.test.ts` for a synthetic public packager's new switch/dropdown with fields, save/load/apply, Custom after either edit, reset, chips, tab conditions and removal sensitivity, with no fixture-ID consumer edits; append only this suite to `test:run-model`, pass the boundary check and report actual cold/five-warm counts/timings.
- [ ] 3.2 Add one `run-declaration-extension-browser.test.ts` real discovery/server-backed persistence smoke for both non-default values in Run/Save preset, reload/restore, Custom and chips; coordinate availability of the three platform smokes with the test-only owner and execute all four explicitly with installed-browser env, without retiring or migrating old browser assertions here.
- [ ] 3.3 Add the exact four-file `test:run-wiring` command and a bounded step in the existing Windows `public-build` job with required installed-browser selection and short scratch; preserve prerequisite/public-build/leak and Node/embedded lanes, execute the command with zero browser skips and document usage/results.
- [ ] 3.4 Run design's applicable types, names, module-boundary, prerequisite-pin, public-build and embedded-boundary checks with short owned scratch plus affected Node/API/owner tests; record results/gaps and preserved baseline behavior, pass strict OpenSpec/body validation, and stop all owned disposable browsers/servers without running the full local suite or touching ports 5192–5195.

## Context and scope boundaries

The foundation supplies `run-model.js`, `run-preset-model.js`, `platform-state.js`, `settings-save-state.js` and adjacent types. Only `settings-writer.js` currently consumes its extracted save transitions. `app.js` still owns factories, preset snapshots/application, chips, feature eligibility and platform/order coordination; `run-presets.js` still compares built-in shapes.

No new production field, Headset Start in parameter, content/startup selector, packaging policy, private plugin, device, signing, native build or visual/wording change. Non-Headset Embedded stays; separately owned Headset fixed-policy work is not implemented here. Actual host/browser launch dispatch, unsupported Headset Run refusal, preset-menu runtime lock and Run refusal on save errors stay explicit launch/transport safeguards, not generic parameter exceptions.

**Parallel ownership:** the test-only browser-to-unit migration (old task 3.6/F.0) is excluded. Its owner owns existing browser case reductions/retirements, the per-assertion inventory and three platform wiring smokes, including new `desktop-run-presets-browser.test.ts`. This change owns new extension pure/browser tests, narrow new adapter/type tests and production/configuration changes. Do not delete or weaken old browser assertions here; coordinate any shared test-file edit first. The four-smoke command needs those three platform smokes available before outcome 3 completes. Coordinator relay is needed if worker-to-worker messaging is unavailable; this is coordination, not authorization to absorb the migration. Keep the separately owned Headset policy change local to its owner.

## Decisions

### 1. One observed context, thin field/tab widgets (outcome 1)

- Resolve the selected platform through the checked registry in both server and page. Share built-in entry metadata and, where needed, serialize owner-qualified identities/build applicability from the server (`src/panel.ts`, `src/run-declarations.ts`); the page cannot infer or select an owner namespace. Missing/invalid owners keep foundation behavior and diagnostics, never borrow a different platform's schema. Use the already normalized declaration capabilities, not a second page capability reconstruction.
- Observe manifest, browser preferences, resolved run defaults, live runtime values, monitor/provider/input sources and readiness once for the models. Declare Desktop/Browser Display/Input running locks with the existing “Stop the app to change this” wording. **FINAL-F1:** fix `PlatformWrite` in `platform-state.d.ts` to represent `carried` receipts, preferably a discriminated normal/rebase union, with a strict positive/negative type regression before typed adapter use.
- Replace `runFields`, `headsetRunFields`, display/input/controller-model/Hand-ray and separate switch factories with one descriptor-to-existing-widget renderer used by Run and `openRunAdjust`. Labels, field IDs needed by launch wiring, loading shells, tooltips, half-row dropdowns, left-packed switches, focus and anchored multi-select behavior remain unchanged. Placement/preset flags put Dev server only on the Platform row and omit it from the dialog. No ID-based parameter picking.
- Parameter edits use owner-bound model patches/application, including hidden unavailable Hands retention; projection/default/retention decisions stay in pure modules. Preference writes remain immediate and manifest edits go through the existing `SettingsWriter` save-model adapter. Keep live 2D host/preview channel effects separate from field choice/default logic.
- Wire platform selection, save and order reducers to small effect adapters for local storage, API, preview/reload, DOM order and errors. Surface/press/request identity, confirmed state, Run pins and order receipts stay model-owned. Async completions return project/request-generation-bound events; add any missing fencing to the pure model rather than putting queue decisions back in app.js. Wait for field saves before whole-manifest platform writes and for platform/field saves before Run/Build/Embed.
- Declare Mouse/Hands/LEFT/RIGHT/Debug conditions in built-in and public Headset declarations; `renderDetail`, `mountSettingsTabs`, `applySettingsView` use eligible-feature/active-tab results, with registered feature content rendered in the page. Selected Build presets and optimistic edits drive the same context. Hidden active tabs select/remember RUN; failure restores eligibility with values. Publish has no lower card and preserves remembered tab/expansion. Shared slot styling, paired widths and native drag behavior do not change.

### 2. Generic preset lifecycle and summaries (outcome 2)

`run-presets.js` keeps transport and menu orchestration, but delegates filtering, comparison, selected/Custom result, save/overwrite/duplicate/rename/delete/reorder/reset decisions to `run-preset-model.js` and existing generic preset decisions. `app.js` consumes `runSnapshot`, preset record/application and declared defaults/keys instead of `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset`, `runValueChips` and copied reset branches. Keep generic UI adapter wrappers only if they contain no platform/key/default decision.

Use declaration summary observations through `run-parameter-summary.js`. Switches contribute their label only when visible and true; enums use actual labels and declaration order; hidden values retain their established comparison behavior. Dev server is absent from save/load/reset/compare/chips. Provider labels retain the existing cache/loading fallback. No fixed chip arrays, parameter-key allowlists or platform-name checks remain in generic consumers; existing server projection/admission continues through the foundation registry, without a new validator or consumer-specific codec.

**Review invariants, not optional fixes:**

- Every old-valid record still loads, including Headset's ignored host fields; a stricter codec must not invalidate the entire store. Preserve exact refusal text, preference suffixes/legacy aliases and no-write-on-read behavior.
- Forced values resolve effective dependencies independently of declaration order; admission and codec agree. Absent/default/forced-fullscreen equality and multi-select set equality stay intact.
- Use the checked entry's owner for reads and writes, never duplicate caller ownership or `plugins.undefined`.
- A 409 rebase settles only captured requests; presses arriving during it drain afterward, with exactly-once settlement and correct rollback across surface switches. Stale completions cannot undo newer intent or another project.
- Parent deletion followed by child/sibling edits retains the intended subtree through ACK/rebase/failure. Busy ends with its save completion, not a later reload.
- **Disabled-provider Fullscreen remains intentionally inconsistent:** give `displayUnavailable` only to field evaluation, not the snapshot for chips/preset/Custom. Saved false remains false in the switch, while snapshot/chips count an external display as fullscreen. `BASELINE_DISABLED_PROVIDER` pins both; this refactor cannot “correct” it.
- Fullscreen's missing preference falls back to `plugins.desktop.fullscreen`; explicit false wins. Unavailable Hands is retained in manifest but excluded from offered values/chips/payload/presets, as main does per consumer.

### 3. Declaration-only extension and bounded browser wiring (outcome 3)

Add a synthetic public packager using only the public plugin API with made-up switch/dropdown IDs absent from core. Its declaration alone supplies fields, Save preset fields, owner-bound non-default storage, restore, Custom after either edit, reset, chips and conditional tabs. The pure extension test covers all these and sensitivity to removing either entry; append only this new suite to `test:run-model`. Do not add a renderer/source/codec/chip special case for fixture IDs.

One `run-declaration-extension-browser.test.ts` uses real discovery and server-backed preset routes: render both fields in Run/dialog, save both non-default values, reload, edit to Custom, apply the saved preset and inspect restored fields/chips. It starts no host/device. Together with the three platform happy-path smokes supplied by the test migration, run exactly four files with installed-browser env. Add one bounded script (`test:run-wiring`) and invoke it in the existing Windows `public-build` job; fail if a browser is absent and use short owned scratch. Preserve all prerequisite/public-build/leak/recorder steps and existing Node/embedded jobs. Browser skips are not executed acceptance.

## Targeted verification

Planning runs only OpenSpec/body validation, name guard and diff checks; no implementation acceptance is claimed. Implementation runs these relevant checks, with commands/results recorded per outcome (no full local suite):

| Area | Command / evidence |
| --- | --- |
| Pure models | `pnpm --filter @xr-build/control-panel test:run-model`; keep DOM/IO-free. Record actual file/case counts and cold/five-warm timings, not the historical count. |
| Type/adapter/storage | `pnpm check:types`; new focused adapter/type tests; `node --test packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-model-boundary.test.ts packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/settings-writer.test.ts packages/control-panel/test/settings-writer-rollback.test.ts packages/control-panel/test/package-run-parity.test.ts` and affected owner/API cases. |
| Real page seams | Only affected layout/focus/tab/drag/width/save-dialog browser files, with explicit browser env; coordinate edits with the test-only owner. |
| Four smokes | `XRB_TEST_ROOT=<owned-short-root> XRB_TEST_BROWSER=<installed-browser> pnpm --filter @xr-build/control-panel test:run-wiring`; exact four files below. |
| Names/boundaries/pin | `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`. Do not refresh security pins or add scanner exceptions. |
| Public builds | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`, with owned scratch/report paths; fixture payloads are not a native build. |
| Embedded boundaries | `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts`, with short `XRB_TEST_ROOT`. |
| Node job coverage | Preserve `.github/workflows/ci.yml` Node tests and four control-panel shards. Run affected Node/API/owner tests locally; full recursive Node/embedded suites remain CI coverage, not a full local run. |
| Plan/final body | `delivery openspec validate run-declaration-ui --type change --strict --no-interactive`; `delivery check-body --body-file <body>` (final mode at completion). |

The bounded browser script runs `node --test --test-concurrency=1` on `desktop-run-presets-browser.test.ts`, `browser-run-presets-browser.test.ts`, `headset-run-presets-browser.test.ts`, `run-declaration-extension-browser.test.ts`, all in `packages/control-panel/test/`. Fixtures bind disposable loopback ports (prefer 0), never dev-panel ports 5192–5195. All owned browsers/servers stop before handoff. Proof and scratch stay outside the checkout in this task's allowed output folder; if Windows path depth needs a shorter root, use a task-owned short alias of that folder and document it, not unrelated storage.

## Risks / Trade-offs

- [Generic-looking page still hides platform adapters] → remove obsolete seams; extension IDs need zero consumer edits, and independent baseline answers remain literal.
- [Final foundation fixes lost while reusing parked code] → start from merged main, reuse only reviewed ideas; retain owner/rebase/capability/baseline regressions and fix the receipt type first.
- [Parallel test/policy edits conflict or drop coverage] → explicit ownership above; no browser retirement here; coordinator relays shared-file changes and smoke availability before final outcome.
- [Async UI differs despite passing pure cases] → focused adapter traces cover ACK/refusal/409/throw/reload and real page tests cover wiring/geometry only.

## Migration Plan

The plan head leaves production behavior identical to main. After approval, implement the three outcomes in order with code and focused tests together. Existing formats and reads require no migration. Roll back code, never user data; unavailable owner-qualified records stay preserved. Update current docs to describe actual wiring and separately owned launch safeguards. Record any gaps instead of relaxing baseline acceptance.
