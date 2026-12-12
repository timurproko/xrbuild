# Design

## Start here

**Base:** main `3536886d` (PR 205), following PRs 191, 197, 200 and 203. Read the five archived declaration designs' start/remaining sections and `test/fixtures/run-model-baseline.ts`; their old holds and multi-outcome splits are historical. See proposal.md for the person's goal. This final slice has **one outcome**, not another consumer migration.

Paths below are under `packages/control-panel/` unless stated.

| Files / functions | Planned work |
| --- | --- |
| `ui/run-model.js` / `displayChipLabel`; `ui/run-page-model.js` / `runSummary`; `ui/app.js` / `runSummaryChips` | First reproduce uncached `constructor` fallback; use an own-property cache lookup, including the default empty cache. Keep page cache IO and all existing wording. |
| `test/run-parameter-summary.test.ts`, `test/run-page-adapters.test.ts` | Pure and actual-page regressions: missing/inherited cache returns raw ID, own cached name and discovered provider still win. |
| New `test/fixtures/run-declaration-extension.ts`, `test/run-declaration-extension.test.ts` | Public, passive fixture and IO-free fields/preset/Custom/reset/chip/tab/removal-sensitivity cases. Reuse checked registry, `runFields`, `runSnapshot`, `applyPresetValues`, `resetValues`, `selectedRunPreset` and `runChipObservations`. |
| New `test/run-declaration-extension-browser.test.ts` | Real public packager discovery and server-backed preset save/reload/restore; use `componentSettingsFixture`, `withBrowser`, `discoverPackagers` and actual routes, not injected discovery responses. |
| `package.json`, new `test/run-wiring.mjs`, new `test/desktop-run-presets-browser.test.ts` | Append only the pure extension suite to `test:run-model`; add fail-closed `test:run-wiring` selecting exactly four files below. Desktop supplies the missing happy path; retain existing Browser/Headset assertions. |
| `.github/workflows/ci.yml` / `public-build`; `docs/development.md`, `docs/embedded-extensions.md` | Add one bounded browser step to that existing Windows job; document parameter authoring and both focused commands. |

**Done:** the two fixture parameters work end to end by declaration alone, the cache regression and unchanged literal baselines pass, exactly four browser files execute without skips, and CI/docs match actual wiring. No renderer, preset modal/store, server validator or chip-code edit is needed for fixture IDs. A demonstrated failure may justify a generic fix with a regression and explicit explanation of the earlier missing behavior.

## Context and boundaries

Fields, lifecycle, page snapshots/application/keys/defaults and chips already consume checked declarations. `displayChipLabel` still reads `known[value.display]` from an ordinary object: absent `constructor` wrongly produces an inherited function. The three-platform literal answers, disabled-provider Fullscreen distinction, hidden Hands retention, provider cache/loading wording, Dev server exclusion and launch guards are not open for redesign.

No product parameter, API/dependency change, storage migration, private plugin, Headset policy/publication change, native/device acceptance or old-browser retirement. Existing Browser and Headset files each contain one test with broader assertions: preserve those assertions rather than absorbing their separately owned reduction/migration. The missing Desktop file is added here, not presumed supplied elsewhere.

## Decisions

1. **Fix the reviewed cache seam first.** Reproduce before changing it, then use an own-property lookup in the pure helper rather than only changing the page's map prototype (the helper's default map must also be safe). Cover `constructor` with omitted cache, inherited entry and own string cache, through pure and actual page composition. Push this passing fix as a small step within the single outcome.
2. **One public declaration, no callbacks.** Proposed made-up platform `lantern` declares `pulseStyle` (dropdown, Soft/Vivid, default Soft, visible when `pulseEnabled` is true) then `pulseEnabled` (switch, default false). Dropdowns retain the existing row before the switch line; chips follow declaration order. Both non-default values are Vivid/true. A registered feature tab can use the same condition for pure eligibility coverage. The fixture imports only the public plugin API; no private core paths. Pure tests supply immutable data/identities and no server, file IO, sleeps or random IDs. Independently handwritten expected values include Custom after either edit, reset, owner-bound projection/restore and omission sensitivity for each entry (remove the dependent predicate/tab when checking removal of its switch).
3. **Real browser persistence.** Materialize a tiny public-contract packager in a disposable workspace outside product sources; let real discovery admit and serve it. Do not assign `panel.packagers`, spoof `/api/plugins`, or POST the saved preset directly. Through the actual page, check initial default/condition, enable switch, inspect labels/options/order in Run and Save preset, save Vivid/true, await real preset and manifest acknowledgements, reload, edit each field to Custom, and apply the stored preset to restore values/chips. Check off/hidden switch absence and dropdown value labels. No host/build/device starts. Removing either declaration entry must break its expected field/round-trip assertion, not merely a fixture-name check.
4. **Exactly four serial wiring files.** `test:run-wiring` invokes a small launcher that requires an existing `XRB_TEST_BROWSER` and explicit writable `XRB_TEST_ROOT` outside product sources, then executes `node --test --test-concurrency=1` on `desktop-run-presets-browser.test.ts`, `browser-run-presets-browser.test.ts`, `headset-run-presets-browser.test.ts` and `run-declaration-extension-browser.test.ts`. Each platform covers fields → preset → platform/surface switch; the extension covers discovery/round-trip. Missing browser fails before tests, never a successful skipped acceptance. Add only this command as a bounded step in Windows `public-build`, selecting installed browser as its current prerequisite step does and using `${{ runner.temp }}/run-wiring`. Preserve timeout, prerequisite/recorder/public-build/leak/upload steps, Node job, four Node shards and embedded lanes.
5. **Authoring docs.** Add a short declaration-only recipe: stable ID, control/options/default, condition, normal owner namespace and default preset/summary behavior; include a switch/dropdown example and focused commands. Replace only the now-stale extensibility-follow-up statements, not product wording or compatibility guidance.

## Targeted verification

Planning executes only strict OpenSpec/body validation, name guard and diff checks. After approval, use the following targeted commands; never the full local suite.

| Area | Commands / done evidence |
| --- | --- |
| Cache and literal parity | `node --test packages/control-panel/test/run-parameter-summary.test.ts packages/control-panel/test/run-page-adapters.test.ts packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-declaration-parity.test.ts` before/after correction; no weakened expectations. |
| Pure fast set | `pnpm --filter @xr-build/control-panel test:run-model`; eighth suite is IO-free. Record actual files/cases and cold/five-warm timings. `node --test packages/control-panel/test/run-model-boundary.test.ts` stays outside timed set. |
| Registry/storage/API | `node --test packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/run-page-model.test.ts packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/plugin-api/test/run-declaration.test.ts packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts` |
| Four browser smokes | With explicit installed browser and owned external scratch: `pnpm --filter @xr-build/control-panel test:run-wiring`; report four executed tests and zero skips, including server/file state after reload. Also retain `preset-save-browser.test.ts` title/focus acceptance in a targeted browser run. |
| CI-critical types/names/boundaries/pin | `pnpm check:types`; `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`. No scanner exceptions or producer-pin refresh. |
| Public builds | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`, with owned `XRB_TEST_ROOT` / `XRB_BUILD_GATE_REPORTS` per `docs/ci-build-gates.md`; fixture payloads are not native evidence. |
| Embedded boundaries | If generic consumers change, use the preceding slice's applicable focused set: `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts`; otherwise record unchanged-lane applicability and gaps. |
| Node tests job | Check that `CI` Node tests still run `check:types` and module/API packages, and all four control-panel shards discover the new `.test.ts` suites. No full local Node/embedded recursion. |
| Publication | `delivery openspec validate run-declaration-extensibility --type change --strict --no-interactive`; `delivery check-body --body-file <task-output>/pr-body.md` (final mode at completion); `git diff --check`. |

## Risks / trade-offs and migration

- [Pure-green but fake-discovery acceptance] → materialized public plugin, actual discovery/server routes, browser-driven save and persisted-state ACKs; no fixture-specific consumer branch.
- [Windows path depth or source-fixture refusal] → all workspaces/profiles/build reports in the assigned external task folder, task-owned short alias only if necessary; no installs/builds in product sources.
- [Browser CI budget or accidental skips] → exact four serial files, installed-browser preflight, bounded existing job; report measured timing and any gaps, not skipped proof.

No data migration; rollback reverts code/tests, never presets or user manifests. Disposable servers use loopback ports (prefer 0), never dev-panel ports 5192–5195. Stop every owned browser/server before reporting. Push small steps within the one outcome and stop at plan handoff until approval; never mark ready or merge.

## Delivered / evidence

- `aed66535` fixes only `displayChipLabel`'s inherited lookup. The new pure and actual-page `constructor` regressions failed before that edit; the unchanged literal/parity command then passed 114 tests. No fixture parameter required a consumer edit.
- `8b2c34a1` adds the public declaration and five pure extension cases. Eight-suite fast set: 211 passed; cold 451.6 ms, five warm runs 445.7/414.0/436.4/449.0/458.8 ms (Node-reported). Final rerun: 444.9 ms. Boundary/import tests stay outside this set.
- `4e8bea28` adds one real-discovery browser round trip; `70259fc7` adds Desktop and the bounded launcher/CI step. All four files passed, no skips, in 29.3 s. Existing Browser/Headset tests and all their assertions are unchanged. Launcher regressions reject missing browser/scratch and skipped summaries.
- **Dialog terminology:** parameters appear in the existing Run adjustment dialog. The separate shared **Save preset** dialog has always contained only destination/name; the browser saves from the Run dialog through that unchanged Save preset dialog. No parameter fields were added to Save preset itself, because that would change the owner-verified shared UX. Developer docs explicitly distinguish them rather than claim those fields exist there.
- Setup-only browser failures were corrected in the fixture, not consumers: target-default capabilities were made explicit and the synthetic packager uses the already-supported WebXR Run choice (host packagers are Build-only). No further generic implementation defect was exposed by the acceptance path.
- Targeted registry/storage/public-API set: 72 passed; shared Save preset title/name/focus: two browser tests passed. Types/names passed; module-boundary and unchanged producer-pin checks passed six tests. Public-build fixtures passed 17 in 53.0 s. Embedded-focused run passed 21/22; the launcher fixture initially reported an opaque icon-build exit code 1, then passed alone in 86.3 s using the shorter direct task root without code changes. This is recorded as a local path/environment sensitivity, not a native/device claim.
- Node tests, all four control-panel shards and embedded/prerequisite/recorder/public-build/leak lanes are retained. The only job addition is a bounded step in the existing Windows public-build job; new `.test.ts` suites are discovered by the ordinary Node shards. No full local suite, native host/device run or reserved-port dev panel was started.
