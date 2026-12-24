# Design

**Base precondition:** PR #182 must be on main and the coordinator must explicitly announce that gate is satisfied. It supplies the existing Run/Build UX, Browser presets, switch tags, conditional tabs and shared platform slots described below. The plan and additions are approved, but implementation is still on hold. PR #190 is not a prerequisite and will not land. This is a self-contained handoff for a fresh implementer; no crew folder or PR discussion is required.

## Start here

### What PR 191 delivered / what remains

**Scope split (approved by the person).** PR 191 delivers only the additive foundation:
- outcome 1: the public version-one declaration contract;
- outcome 2: the registry, bindings and server preset persistence driven by declarations;
- outcome 3: the pure Run field, preset, platform and save models, with the fast `test:run-model` set and the recorded migration audit.

`ui/pages/app.js` still uses its own factories, so nothing the person verified in PR #182 changes. A separate change and PR delivers the page-code migration, the generic preset lifecycle and chips, and the declaration-only extensibility test. Its tasks are listed verbatim below.

**Parked work.** Branch `refactor/run-declaration-ui` (commit `1d731a1f`, pushed, no PR) holds an unfinished, unreviewed start on old task 4.1–4.3: the app.js field renderer, platform-state wiring and feature tabs, plus a declared running lock. It was stopped while replacing the order bookkeeping. It branches from `b200111b`, before this PR's final review fixes, so merge main into it first, then check every hunk against the rules below. Do not trust it as finished.

**Remaining tasks, verbatim (the follow-up change takes them over; group numbers are the old ones):**

- [ ] F.0 (was 3.6) Migrate the 16 U files' Run browser cases and relevant logic in P/M files using the exact design inventory; record their destination tests in comments or the inventory, keep server-only assertions in Node integration tests and retain old browser cases until consumers use the models and checkpoint 6.2 wiring passes; verify every original behavioral assertion has an equivalent destination, including older failing traces.

#### 4. Thin shared Run fields and feature-owned settings tabs

- [ ] 4.1 Replace `runFields`, `headsetRunFields`, display/input and separate switch factories in `packages/control-panel/ui/pages/app.js` with rendering of `run-model.js` descriptors for Run and `openRunAdjust`; pass the fast script and retain only real geometry/focus/menu assertions in `test/run-field-layout-browser.test.ts` and `field-focus-ring-browser.test.ts`.
- [ ] 4.2 Make parameter edits, platform presses/surface changes, refreshed projects/layout and save completions in `ui/pages/app.js`/`ui/services/settings-writer.js` execute model effects and return generation-bound events; pass table-driven model traces plus thin Node adapter tests so rapid edits remain optimistic and save completion clears busy state without another platform branch.
- [ ] 4.3 Declare Mouse/Hands/LEFT/RIGHT/Debug conditions in `ui/shared/models/platform-declarations.js` and the Headset public declaration; have `renderDetail`, `mountSettingsTabs`, `applySettingsView` in `ui/pages/app.js` render model-filtered tabs and active-tab effects; pass `test/run-model.test.ts` visibility/rollback matrices and the genuine keyboard/role cases in `test/settings-tabs-browser.test.ts`.
- [ ] 4.4 Preserve Platform-row Dev server, Publish's absent lower card, non-Headset Embedded controls, Headset Run refusal, slot segment styling and native drag behavior in `ui/pages/app.js`; pass the fast state/model set and affected page-only `test/platform-drag-browser.test.ts`/`platform-slot-width-browser.test.ts`, documenting any legitimate launch-only checks remaining outside generic consumers in this change's design.

#### 5. Generic preset lifecycle, defaults and summaries

- [ ] 5.1 Make `packages/control-panel/ui/features/apps/run-presets.js` transport/menu adapters use `run-preset-model.js` operations instead of shape-derived kinds and copied keys; pass pure save/overwrite/duplicate/rename/delete/reorder/selection tests plus `test/run-presets-state.test.ts` for real storage compatibility.
- [ ] 5.2 Replace `currentRunValues`, `applyRunValues`, `runPresetOptions`, `appRunPreset` and `runPresetKey` decisions in `ui/pages/app.js` with declared model snapshots/patches; pass `test/run-preset-model.test.ts` cases for exact preference suffixes, legacy aliases, unavailable Hands retention, multi-select set equality and absent/default/forced-fullscreen equivalence.
- [ ] 5.3 Replace `runValueChips` and reset/default branches in `ui/pages/app.js` with model results using `ui/shared/models/run-parameter-summary.js`; extend `test/run-parameter-summary.test.ts` and `test/run-declaration-parity.test.ts` for every platform's chip order, labels, hidden switches, Dev server exclusion and no cross-platform leakage.
- [ ] 5.4 Reduce `test/browser-run-presets-browser.test.ts` and `test/headset-run-presets-browser.test.ts` to one fields/preset/platform wiring happy path each, add new `test/desktop-run-presets-browser.test.ts`, and preserve shared Save preset focus/title behavior through existing `test/preset-save-browser.test.ts`; run those targeted files with an explicit browser env rather than treating skips as passes.
- [ ] 5.5 Remove obsolete Run/preset factories, chip arrays and parameter-key/platform-name exceptions from `ui/pages/app.js`, `ui/features/apps/run-presets.js` and `src/run-presets-state.ts`; re-read the named seams in design Start here and pass the fast model/API/storage sets, ensuring the renderer is only a field/tab/chip/effect adapter and docs reflect the actual public contract.

#### 6. Declaration-only extensibility and final parity wiring

- [ ] 6.1 Add a synthetic public packager declaration containing a new switch and dropdown in new `packages/control-panel/test/run-declaration-extension.test.ts` and append it to `test:run-model` in `packages/control-panel/package.json`; assert pure fields, preset projection/restore, Custom, reset, chips and conditional tabs using IDs absent from core, and prove removing either declaration entry fails without consumer edits.
- [ ] 6.2 Add one `packages/control-panel/test/run-declaration-extension-browser.test.ts` fixture wiring smoke through real discovery/server-backed preset endpoints, saving/reloading/restoring non-default values; run it plus the three platform smokes, retire the now-duplicated U browser cases and account for the final 20-file browser inventory without introducing production Run fields or changing separately owned Headset packaging policy.
- [ ] 6.3 Add only the bounded four-smoke command to the existing browser-capable Windows job in `.github/workflows/ci.yml`, preserving its prerequisite/public-build/leak steps and explicit installed-browser/short-scratch configuration; check that regular Node shards discover the pure suites and that skipped browsers cannot be reported as executed acceptance.
- [ ] 6.4 Check applicable types/names/module-boundaries/prerequisite-pin/public-build/embedded-boundary commands listed in design against the final touched paths, run only relevant targeted checks locally with owned short scratch, document results/gaps/timings and all preserved assertion destinations in this change, then run strict OpenSpec/body validation and stop every owned disposable process; no full local suite, native/device proof, ready transition or merge is part of this implementation handoff.

**Audit gaps the follow-up must close (from "Migration audit (task 3.6)"):**
- Desktop/Browser Display and Input are locked while running only by the page-wide `lockSavedSettingsWhileRunning` (tooltip "Stop the app to change this"). Declare that lock: `disabledWhen` running.
- The hidden-Hands `keepHand` decision in app.js should use `applyPresetValues`.
- `fieldErrorSentence` has no Node test.
- The server's `versionFrom` handling has no Node test.
- These page decisions stay outside the models, and the follow-up must keep them:
  - Headset-slot Run is disabled;
  - the preset menu locks while the app runs;
  - Run is refused while a save error is pending.
- `headset-inputs-browser` asserts an old checkbox UI and is retired, not ported.

**Review lessons. Keep them; each one has a regression test that must stay green.**
- **Admission must match main exactly (cp2 B1).** Every legacy record main accepted must still load beside other presets; one refused record refuses the whole store. Headset records may carry host fields such as monitor, fullscreen and flat. Classification checks `legacyEnvelopeProblem` first, in main's order, with main's messages. Comparisons read records leniently.
- **Admission must agree with the codec (cp2 B2).** A forced value must be one of the declared options, distinct and of the right type. `defaultSource` applies to switches only. Static options are never empty.
- **Forced values depend on effective values (cp2 B3).** Resolve them by fixed-point iteration, independent of declaration order. Comparison uses the same effective values.
- **One capability answer (cp2 B4).** When a declaration omits `capabilities`, admission uses the legacy packager capabilities, or else the target defaults. `platformRuns[*].capabilities` always equals `platformCapabilities`.
- **Fullscreen fallback (cp2 F1).** With no saved preference, `manifestDefault` (`plugins.desktop.fullscreen`) decides; an explicit false still wins.
- **Error text (cp2 F2).** Refusal messages are main's exact strings, pinned with anchored regexes. Never alternate between old and new text.
- **A press during a 409 rebase (cp3 B1).** The rebase settles only the presses it carried. A newer choice pressed meanwhile is written afterwards and is never reported as saved by the older rebase.
- **The owner comes from the registry entry (cp3 B2).** `applyPresetValues` and `runSnapshot` use the checked entry's owner (the declaration's platform). A caller never passes it, so values never land under `plugins.undefined`.
- **Disabled display provider (cp3 F1).** This is a known main inconsistency, kept on purpose:
  - Give the `displayUnavailable` fact only to `runFields`. The switch then shows the saved Fullscreen, as main's `desktopRunSwitches` does.
  - The snapshot behind chips, presets and the Custom comparison never receives it, so the external display still counts as fullscreen there, as in main's `currentRunValues`.
  - `BASELINE_DISABLED_PROVIDER` pins both answers. Correct it only through an explicit, separately approved change.
- **The timed pure set stays pure (cp3 F2).** `test:run-model` starts no server and reads no files. HTTP and file-store cases live in ordinary Node suites, such as `platform-order-store.test.ts`.
- **Write baselines by hand.** Copy expectations from main, or run main's actual functions; never compute them with the model under test. Review proofs ran main's real `app.js` functions over thousands of combinations (switch locks, input chips, display options, Headset queue interleavings). Expect the same depth of review for the page migration.

### Goal, in the person's own words

> the run presets functionality is a shared contract, so we do not hardcode it for every platform; there is a shared API and all platforms use the presets system uniformly, so if an additional parameter is added to a platform it is supported by the preset system automatically, not hardcoded every time

The second approved goal is to make the Run/preset behavior **FAST TO TEST**: extract pure data models/state transitions, re-express browser-only behavioral combinations as millisecond Node tests, and leave the browser as a thin integration/presentation layer. This changes neither product behavior nor the shared delivery workflow.

Read `README.md`, `AGENTS.md`, the shared change-delivery skill, `docs/development.md` (Module boundaries), `docs/embedded-extensions.md` (Published plugin API), this complete change and the two affected main specs before coding. When and only when the base gate is satisfied, the first shell command, from the existing task checkout, is:

```bash
cd C:/Users/tprokopiev/.treehouse/xrbuild-cbafe8/6/xrbuild && git fetch origin && git merge --no-edit origin/main
```

If continuing in a differently located task checkout, substitute that checkout's absolute path; keep this branch and PR. A conflict is a blocker to resolve, not permission to implement against unmerged PR code. Do not fetch/merge PR #190. Before the gate, only planning changes are allowed.

### Decisions already taken; rejected work

- One optional public version-one Run declaration covers built-ins and plugins. The public plugin API addition is approved, including types, next package minor version, inventory, docs and tests. Compatible API major stays one.
- Desktop and Browser use the same declaration shape internally; the public Headset packager supplies its declaration. A plugin that declares nothing keeps its previous target-derived behavior.
- Every field, modal, preset store/validator, Custom comparison, reset, default, summary and feature-tab condition consumes the same declaration/effective model. Three hidden platform-specific adapters, callback field factories and a UI-only schema are rejected: they reproduce the duplication instead of solving it.
- Pure modules and fast table-driven Node coverage are part of this PR, not a separate cleanup. No DOM shim, browser, server, sleep or filesystem fixture is allowed in the pure unit set.
- Existing saved state stays compatible, with no writes on read. Destructive migrations and validation that erases temporarily unavailable hardware choices are rejected.
- The requested Headset Start in parameter, `headset.startMode`, Immersive/Framed selection and corresponding chips/types are **dropped** by the person. Headset packaging becomes fixed Online + Immersive, owned separately. This PR must not add a selectable content/startup policy or implement that packaging change. PR #190's proposed selectable startup backend is abandoned, not a dependency.
- Platform segment redesign, all-tabs equal widths and independent Run/Build orders were rejected. Keep natural main-style buttons and one shared slot order/selection; only paired Browser/Station minimum widths match. Do not undo that decision while extracting state logic.
- Keep one PR, now six checkpoints after adding fast-test extraction. Propose a split only if a checkpoint proves too large to review; obtain approval before changing outcomes. A possible cut is public contract/baselines, atomic all-platform model+consumer migration, then final fixture wiring. Do not ship a half-migrated client/server pair or defer Desktop.
- No private plugin edits, hardware, signing, production publication, native host build, port changes or new preset UX. Ports 5192–5195 must not be touched.

### Read these exact current code seams first

Pointers were inspected on the intended base source `fix/fixes-stream` at `4b62793d74a6558a20b673abba317456f048fa3d` (PR #182). Resolve by function name after merging main; line numbers are intentionally not the source of truth. All paths below are repository-relative.

| File | Functions/data and why |
| --- | --- |
| `packages/control-panel/ui/shared/models/platform-declarations.js` | `PLATFORM_SLOT_MAPPING`, `TARGET_CAPABILITIES`, `platformCapabilities`: existing catalog, paired surfaces and overlay defaults. Extend it, do not create a competing catalog. |
| `packages/control-panel/ui/shared/models/platform-choice.js` | `platformChoices`, `selectPlatform`, `platformChoiceOf`, `switchRunSettings`, `refreshedDesktopDisplay`: offered platform identities, per-platform retained Display/Input and unavailable monitor handling. |
| `packages/control-panel/ui/shared/models/platform-order.js` and `platform-order.d.ts` | `platformSlotsFor`, `platformSlotFor`, `platformOrderFor`, `orderedPlatformChoices`, `platformSlotsAfterDrop`: already DOM-free order/migration functions and the typed server import pattern. |
| `packages/control-panel/ui/pages/app.js` | `desktopRunSwitches`, `browserRunSwitches`, `runSwitchFields`, `displayField`, `inputField`, `headsetInputField`, `controllerModelsField`, `headsetHandRay`, `runFields`, `headsetRunFields`, `runOptionFields`, `openRunAdjust`: duplicated field factories, modal and Dev server placement. |
| `packages/control-panel/ui/pages/app.js` | `runPlatformKind`, `runPresetKey`, `currentRunValues`, `applyRunValues`, `runPresetOptions`, `appRunPreset`, `runValueChips`, `runDisplayLabel`, `appRunOption`, `setAppRunOption`: projections, storage identities, defaults and hand-maintained summary list. |
| `packages/control-panel/ui/pages/app.js` | `appHandAvailability`, `handsRunOnPlatform`, `handsOffered`, `offeredInputs`, `cursorSettingsField`, `renderDetail`, `mountSettingsTabs`, `applySettingsView`: effective input availability, section construction and remembered active-tab fallback. |
| `packages/control-panel/ui/pages/app.js` | `sharedPlatformSlot`, `slotChoice`, `choosePlatform`, `selectProjectSurface`, `savePlatformChoice`, `runPlatformSave`, `platformChoiceManifest`, `previewPlatformChoice`, `retainPlatformPreview`, `rebasePlatformChoice`: selected-slot optimistic saves; `platformPresses`, `platformSwitches`, `pressConfirmedSlots` distinguish presses from surface switches. |
| `packages/control-panel/ui/pages/app.js` | `persistPlatformOrder`, `acceptPlatformOrder`, `syncPlatformOrderDOM`, `wirePlatformDrag`: separate order save queue/rollback; `projectSurface`, `useRunPlatform`, `releaseRunSurfacePins`, `startProjectRun`: launching must retain the displayed surface and await pending settings. |
| `packages/control-panel/ui/services/settings-writer.js` | `SettingsWriter.enqueue`, `overlay`, `drain`, `retry`, `discard`, internal `changes`, `put`, `overlaps`: field-intent merging, confirmed base, retries, conflict handling and rollback; extract transitions rather than duplicate this logic. |
| `packages/control-panel/ui/shared/models/headset-inputs.js` | `headsetInputs`, `headsetRunValues`, `withHeadsetInput`, `withControllerModels`, `CONTROLLER_MODEL_MODES`: current defaults, default elision and wire projections. |
| `packages/control-panel/ui/features/apps/run-presets.js` | `sameRunValues`, `runPresetKind`, `runValues`, `runPresetStore`, `mountRunPresets`: shape discrimination, fixed keys, transport and menu orchestration. |
| `packages/control-panel/ui/shared/models/run-parameter-summary.js` | `runParameterTags`: already has the correct switch/hidden-tag rule; preserve it and supply model observations. |
| `packages/control-panel/ui/features/shell/preset-menu.js` | `mountPresetMenu`, nested `openSave`, `refreshRead`, `perform`: universal Save preset, empty new name, cached menu/read ordering; DOM work stays here, pure decisions move out as needed. |
| `packages/control-panel/src/run-presets-state.ts` | `RunPresetValues`, `runPresetValues`, `withRunPresetValues`, `readRunPresets`, `mutateRunPresets`, internal `validate`, `writeRunPresets`: fixed schema/application plus locked atomic storage. |
| `packages/control-panel/src/panel.ts` | `Panel.packageRun`, `packageBuild`, Run-preset request handler and `GET plugins` handler: actual owner of preset routes, selected-preset Build resolution and plugin capability serialization. Do not look only in server.ts. |
| `packages/control-panel/src/projects.ts`, `project-run-settings.ts` | `HeadsetSettings`, `HeadsetInputs`, `headsetInputsOf`, `validateManifest`; `readProjectRunSettings`: manifest validation and user-owned settings for bundled projects must not be bypassed. |
| `packages/control-panel/src/packagers.ts` | `PackagerMetadata`, `Packager`, `discoverPackagers`: optional declaration admission and selected owner. |
| `embedded/plugins/platform-headset/packager/src/packager.mjs` | `createPackager`: return the Headset declaration here through the public contract; no packaging/startup algorithm changes. |
| `packages/plugin-api/index.ts`, `browser.js`, `api-surface.json`, `package.json`, `test/surface.test.ts` | `PLUGIN_API_VERSION`, public exports and exact runtime inventory. Current package is 1.4.0; choose next minor after merging main. |
| `packages/control-panel/test/component-settings.fixture.ts`, `browser-fixture.ts`, `run-presets-state.test.ts`, `platform-order.test.ts`, `settings-writer*.test.ts`, `run-parameter-summary.test.ts` | Existing integration fixture, explicit browser opt-in, storage tests and fast unit precedents. Browser inventory/migration map is embedded below. |

### Checkpoint order, done criteria and targeted commands

Each row matches one PR outcome and tasks.md group. Commit/push/tick outcomes following the shared delivery skill; this document does not redefine delivery. Tests for a checkpoint land with it, not all at the end. New test names below are proposed files, not existing tests claimed to pass.

| Checkpoint | Done criteria | Focused verification |
| --- | --- | --- |
| 1. Public contract | Typed optional declaration, passive bounded validator, compatible package minor, inventory/docs and strict positive/negative type fixtures; literal merged-base expectations captured before consumer replacement. | `node --test packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts packages/plugin-api/test/run-declaration.test.ts`; `pnpm exec tsc -p packages/plugin-api/test/tsconfig.run-declaration.json` (new strict no-emit fixture config). |
| 2. Registry/bindings/server | Desktop/Browser/Headset use one normalized shape; generic bindings preserve old formats, revisions and atomicity; undeclared/unavailable owner cases work. | `node --test packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/platform-capabilities.test.ts` plus new HTTP owner/registry cases in those fixtures. |
| 3. Pure models/state machines | Fields, values, preset operations, chips, visibility and both slot queues have input-to-data APIs; behavioral combinations covered without DOM/IO; migration map implemented without losing assertions; fast script and measured timing available. | `pnpm --filter @xr-build/control-panel test:run-model` (new, exact file set below); existing `node --test packages/control-panel/test/settings-writer.test.ts packages/control-panel/test/settings-writer-rollback.test.ts packages/control-panel/test/platform-order.test.ts`. |
| 4. Thin fields/tabs renderer | Run/modal consume one fields model; feature tabs consume model predicates/selection; shared widgets retain layout, focus, anchored menus and disabled explanations; no named-platform factories remain. | Fast script plus browser `run-field-layout-browser`, `field-focus-ring-browser`, `settings-tabs-browser` using the browser command convention below; update only genuinely page-dependent assertions. |
| 5. Thin preset/summary integration | Menu/store adapters consume pure preset/summary decisions; Dev server excluded; all old operations/keys stay compatible; renderer reads no parallel lists. | Fast script plus `node --test packages/control-panel/test/run-presets-state.test.ts`; three platform happy-path smokes below. |
| 6. Fixture wiring/parity | Declaration-only new switch/dropdown passes pure and actual server/page wiring; three platform smokes run in CI, exhaustive behavior stays unit-tested; no production field or fixed Headset policy change. | Fast script, four wiring smokes below, affected real-page files from inventory, public API checks and the applicable CI-critical checks below. |

### What must not change: owner-verified behavior from PR #182

PR #182 is the source of the following behavior, not an instruction to reopen its already verified visual fixes. These are implementation acceptance facts, copied here so its discussion/checklist is unnecessary:

- Run > Browser has RUN first, its own preset list, standard presets icon, immediate Custom/chips and saved selection. Desktop and Browser show Fullscreen/2D as labelled switches below dropdowns; only Dev server is on the Platform row. Dev server never enters modal, preset or summary and never makes a preset Custom.
- Desktop/Browser Input menu items are checkbox + label without descriptions; the menu remains open and anchored while toggling. Effective unavailable Hands is excluded from field selections, chips, run payload and presets on **both** Desktop and Browser, but its saved manifest choice is retained for a platform where available.
- Headset Input defaults to Hands + Controllers; Hand ray defaults off; models default Realistic, with option order Off, Realistic, Simple ray. Input remains a half-row field for None/Hands/Controllers/both, Controller models occupies the other half only with Controllers, and Hand ray stays on a following left-aligned switches line only with Hands. Run/modal show all static fields immediately; completed saves leave no idle spinner.
- Visible true switches emit their label only (Hand ray, Fullscreen, 2D); false or hidden ones emit nothing. No Hand ray off, Windowed or inverse 3D tag. Dropdown/multi-select chips show actual selected labels; switching platforms cannot leak another platform's chips.
- LEFT/RIGHT exist only with effective Headset Controllers, immediately on edits and selected Build presets. A hidden active tab falls back to remembered RUN; failed saves roll fields and tab visibility back together. Mouse/Hands feature tabs follow the same principle. Overlay is effective on host Desktop/station-style targets when the Debug module exists, not Browser/Headset; a declared capability overrides target defaults.
- Headset Run is disabled with the unsupported-run tooltip and server refusal, without preparation/job admission. Build uses the selected Run preset or Custom. Publish has no lower Settings card and must not overwrite remembered settings expansion/tab.
- One selected slot per project maps Desktop↔Desktop, Headset↔Headset, Browser↔Station across Run/Build. It applies before the first frame and survives reload. Missing platform on one surface shows that surface's first option **without overwriting** the shared slot. Old selection keys migrate read-only, Run first, then Build. Publish has no platform selector and must not rewrite this slot.
- Order is likewise one saved slot list; unmapped platforms follow in declaration order. Drag release anywhere computes a clamped position, applies immediately, saves in background, rolls back both surfaces together on failure, clears dimming on dragend/cancel and does not show Refreshing; a no-op does not write.
- Segment markup/height/padding/centering/native drag image remain the ordinary main style: 36px normal height, 6px vertical and 12px horizontal padding. Only Browser/Station paired min-width is adjusted from off-screen natural label measurements after fonts/zoom changes. No grid buttons or hidden measure spans inside buttons.
- Upper Project tools remains three dots; folder actions stay first in its end-aligned menu with ellipsis labels and no Opening pill; plugin-folder feedback and the lower gear are unchanged. Shared Save preset has exactly that title, empty new name, initial focus and disabled Save/Enter until a trimmed nonempty name; Rename/Duplicate keep their existing initial values.
- Controller mapping None-first lists, illustration hover/focus/open tint and click-again-close remain unchanged; the removed decorative indicator ovals, handle-end strap tab and small nested side diamonds stay absent. App component settings, cursor live settings, Debug widgets, preset menu focus and unrelated UI keep their existing behavior. Non-Headset Embedded controls remain; do not restore a Headset Embedded/startup choice removed by separate product work.

### Known concrete traps and evidence limits

1. A boolean's final default can delete the whole `headset` object; a subsequent toggle sets `headset.handRay`. Replaying parent deletion after child setting loses intent. PR #182's latest writer merges at the shallower path using the whole intended subtree and rebases pending before-values after each ACK. Preserve siblings, not just the changed child. Cover alternating on/off/on and simultaneous Controllers changes.
2. A failed platform press followed by a surface switch still owns slot rollback. A surface switch must not be mistaken for a newer platform press. Conversely an older failure must not undo a newer press. Cover success, thrown/network/500 failure, returned false/400 fields, 409 rebase success and refused conflict, plus reload/job events while pending.
3. Current Run values must use **offered** inputs on Desktop as well as Browser. Retaining unavailable Hands in the manifest is not permission to put it in a snapshot/summary/run request. Applying another input value must not erase the retained choice.
4. Display and monitor form one dropdown but multiple stored paths. Forced 3D fullscreen compares by effective true, not the ignored stored flag. Label fallback caches a known provider name while providers load; do not replace it with a raw ID in chips.
5. The combined Headset browser fixture historically waited for a modal PUT hold that sometimes never attached. Several old fixtures also assumed obsolete Headset run or Publish sections. At the inspected head there are newer effective-input and failed-slot/surface regression files. Treat historical failures as baseline questions, not evidence that current failures may be waived. Replace orchestration sleeps with reducer traces/request ACKs, never weaker expectations.
6. A prior controller illustration fixture loaded runtime source directly and broke module-boundaries CI. PR #182 fixed it by using `sdkModuleSource` in `packages/control-panel/src/server.ts`, the same path the real SDK route serves. Do not import another package's src/test tree or create a scanner allowlist exception for this refactor.
7. `src/layout.ts` imports browser-safe `platformSlotsFor`; a missing `.d.ts` previously caused TS7016. The inspected base now has `ui/shared/models/platform-order.d.ts`. New JS model modules imported by TypeScript need accurate adjacent declarations or a typed owning public entry; do not reintroduce implicit-any imports.
8. Tests under this deep Windows checkout have exceeded 260-character spawned-tool paths; an embedded fixture's esbuild failed with The service was stopped/spawn. Run fixtures through the managed `pnpm test:focus` runner (example below), which uses short owned run storage, not a root inside a long checkout. Failure was path-length-related, not permission to alter package policy.
9. Runtime export inventory does not check erased types. Add explicit strict type fixtures and browser dependency checks. Plugins use public API entries only; core owns schema resolution and must never trust a request-supplied declaration.
10. CI draft skips are not passes. Native host build/tests do not run on ordinary PRs/main pushes. No device, APK cold-launch, signing, real native build or hardware result has been established by this planning task; fixture success must not be described as that evidence.

## Context and scope

The current app.js has platform knowledge in field factories, current/apply values, reset defaults, chips, feature section applicability and selection-save coordination. `ui/features/apps/run-presets.js` has shape-derived kinds and a fixed key comparison; `src/run-presets-state.ts` has a second whitelist. The earlier inventory counted 25 `isHeadset`/`isPackagedHeadset` checks, some of which are legitimate backend launch decisions. Completion means no platform-name checks, field factories, chip lists or key lists in **generic Run/preset/settings-applicability consumers**, not deleting actual host/web execution backends.

Goals are one parameter contract, deterministic pure models, compatible state and declaration-only extension. No new production Run field, UI design, dependency setup on discovery, device start or packaging policy belongs here.

## Decisions

### 1. Optional public, data-only version-one declaration

Add `run?: PlatformRunDeclarationV1` to packager metadata; publish types, declaration validator and version constant through the public plugin API. The owning module/evaluator is Node-free; the Node root re-exports from it, never the reverse. Extend the existing browser entry without a Node transitive graph. Add the narrow control-panel public entry needed by plugin-api rather than a cross-package implementation import. Update `api-surface.json` and strict type fixtures; the plugin API package test script must execute the fixture type-check command in CI, not rely on TypeScript-erased Node tests. Use the next package minor (1.5.0 if 1.4.0 is still current), keeping `PLUGIN_API_VERSION = 1`.

A declaration contains stable platform/preset identity, ordered parameters, capabilities (`debugOverlay`) and ordered feature-owned settings tabs. Parameters contain `id`, `label`, `control` (dropdown/multi-select/switch), ordered `{value,label}` options or registered option source, default or registered default source, `visibleWhen`, `preset`, summary policy, admitted bindings and effective/disabled rules with explanations. Placement metadata keeps Dev server on the Platform row without a parameter-ID branch. Static plugin parameters require no new core option source.

Predicates are bounded JSON `equals`, `includes`, `all`, `any`, `not` over declared IDs/context facts; no code, routes or arbitrary imports. Tabs refer to registered feature content (Mouse/Hands/left/right controller mapping/Debug) using those same conditions. Validate unique IDs, option/default types, references, cycles, owner bindings and caps: 64 parameters, 200 options per field, 16 tabs, 8 predicate levels, 64 KiB serialized declaration. Invalid/unsupported declarations report owner-qualified discovery problems; absence gets the prior target default. Normalize the earlier top-level capabilities compatibility field only at ingestion; do not keep two sources of truth.

### 2. Registry, reusable bindings and compatible storage

Extend `ui/shared/models/platform-declarations.js` as the catalog/slot entry point, backed by browser/Node-shared pure modules. Desktop/Browser use the public shape; Headset returns it from its public packager factory. Publish only validated JSON; server/browser resolve the same selected owner. Disabled, conflicting or missing owners cannot borrow another schema.

Generic sources supply provider/monitor/input labels and readiness facts. Generic bindings support scalar paths, option projections (Display → display + monitor), membership-to-boolean paths (Headset inputs), declared default elision and existing browser preferences. New plugin values use an admitted `plugins.<owner>.run` namespace: the registry resolves owner to the plugin's existing logical manifest key, while origin-qualified plugin/service identity is retained separately in `runPlatform`. Callers cannot choose the owner key or claim another plugin's namespace. Reviewed compatibility bindings retain legacy Desktop/Browser paths and Headset's `headset` namespace. Reject prototype keys, cross-owner paths and arbitrary core writes. A normal new parameter requires only declaration entries, not callbacks or a platform-specific codec.

Preserve `config/run/presets.json` version 1 and existing `display`, `monitor`, `inputs`, `fullscreen`, `flat`, Browser `platform: 'browser'` and nested `headset` records. Classification/projection is declared compatibility data. Keep Desktop's unsuffixed selected-preset key, Browser/Headset suffixes and existing fullscreen/flat preference keys. Defaults are in-memory on read; retain unrelated/hidden values and legacy input aliases until an explicit write.

New platforms without legacy format use additive owner-qualified `runPlatform` and `parameters` fields, with declared `parameters.<id>` bindings. Unknown-owner records remain bounded/preserved/unavailable; rename/reorder/delete must not discard them, and value mutation/application is refused without a schema. Existing passthrough data is not authority for new unchecked keys. Do not validate provider availability destructively at read time. `src/run-presets-state.ts` delegates pure projection/validation and retains filesystem locking/revisions/atomic replacement and bounds. `Panel.packageRun` resolves selected preset versus Custom; `withRunPresetValues` applies only admitted build bindings (Browser preview settings do not overwrite package manifest settings).

### 3. Pure models and explicit effect adapters

Proposed owning modules are `packages/control-panel/ui/shared/models/run-model.js`, `run-preset-model.js`, `platform-state.js`, `settings-save-state.js`, with adjacent `.d.ts` declarations for server/type consumers; shared declaration types/admission may live in `src/run-declarations.ts` with a browser-safe owning entry. Exact internal naming may follow the code, but these responsibilities and their IO-free boundary are mandatory:

| Pure boundary | Inputs → outputs |
| --- | --- |
| Fields/effective model | Checked declaration + raw manifest/preferences + supplied option/readiness/runtime facts → normalized effective values, ordered field descriptors, options, disabled reasons, visibility and layout groups. |
| Preset model | Declaration + immutable records/current snapshot + operation/name/ID supplied by caller → save/load/apply patches, filtered records, selected/Custom result, equality and reset values. IDs, clocks, hashes and transport revisions are supplied data, not generated by the model. |
| Summary/tab model | Same effective snapshot + declaration + remembered tab → chips, eligible feature tabs and fallback/remember effect. |
| Slot/queue model | Mapping + available choices + layout/preferences + event → new selected slot/surface/order state and explicit persist/read/write/notify effects. Selection and order use distinct queues/receipts, not conflated state. |
| Save model | Confirmed manifest/revision + queued field intents + read/ACK/failure/retry/discard event → merged overlay, next write intent, bounded retry/conflict/rollback outcome and busy/error descriptors. |

Reducers return new data, e.g. `{ state, effects }`; they do not call fetch, localStorage, DOM, timers, filesystem, EventSource, random IDs or a global singleton. The thin app/menu/transport adapters execute effects and feed completion events back with project/intent/request-generation IDs. Supply all observed inputs explicitly, including option availability and run phase. Freeze/clone test inputs to catch mutation. Preserve current `SettingsWriter` external orchestration where useful, but make its transitions independently callable; a mock DOM or a fake server around app.js is not a pure model.

Use logical events such as parameter edit, platform press, surface switch, incoming projects/layout, write ACK, stale-revision response, field validation refusal, conflict, transport failure, retry and discard. Keep the last confirmed slot, pending press ownership and surface-switch count/identity separately. A failure rolls back only the intent it still owns; stale completion cannot replace a newer intent or another project's state. Parent/child path merging uses the intended whole subtree and rebase after ACK.

Table-drive presses (single/on-off/on-off-on/multi-field), surface switches (none/Run→Build/Build→Run/Publish), replies (success/400/409 rebase success/refusal/500/throw), reply order and intervening job/project/layout events. Assert full emitted effect sequence, current fields/chips/tabs/preset selection, confirmed state and no extra write for no-op. Include independent projects and two quick cross-surface order drags. Do not merely copy a few happy browser paths or derive expected answers with the production declaration under test.

### 4. Thin rendering and preset orchestration

The renderer maps field descriptors to existing shared dropdown/multi-select/switch widgets and turns events into model events. It must not choose parameters, defaults, feature tabs, preset keys or chips itself. Run and Save preset use the same model, with the latter excluding `preset: false`. Dropdowns remain half columns/two per row, switches on a following left-packed line; dynamic choices cannot delay the field shells. Keep keyboard/focus/anchoring and locks.

Snapshot/compare/reset/save/load/summary decisions come from pure modules. Multi-select compares as sets; absent values resolve declared defaults; forced fullscreen compares effective true; hidden saved values retain the established comparison semantics. Dev server is `preset: false, summary: false`, excluded from preset editing/storage/comparison/reset. Visible true switches emit label only; false/hidden switches emit nothing. Choices use declared labels/empty label. Monitor/provider label fallback is source data, not a renderer chip list.

Feature tabs consume the same optimistic snapshot as fields/chips, including selected Build preset values. Losing an active feature selects/records RUN immediately, with availability rollback coordinated with field rollback. Display geometry, focus management and registered feature content remain UI responsibilities, not reasons to keep state logic in app.js.

## Browser inventory and before/after test strategy

### Count and classification on the intended base

Inspected PR #182 branch `fix/fixes-stream` at **`4b62793d74a6558a20b673abba317456f048fa3d`**. Count: **34 feature-focused `*-browser.test.ts` files** under `packages/control-panel/test` directly assert Run parameters/presets, shared platform selection/order/save behavior or associated settings/chip presentation. Every counted file is listed once below. This is an assertion-scope inventory, not every file with the word Run: pure header/stats, device/Hands-editor-only suites and incidental platform setup in publication tests are excluded. Mixed files are counted once and must retain unrelated coverage. Refresh the inventory if merging main changes these files; do not silently omit new regressions.

`U` = migrate Run behavior to Node models and retire this source file's Run browser cases; preserve its server-only cases in Node integration tests. `S` = reduce to one platform wiring happy path. `P` = retain only genuine page assertions; move state combinations into models. `M` = migrate Run logic, retain unrelated/page-dependent cases in the mixed file.

| Existing file (all under `packages/control-panel/test/`) | After migration |
| --- | --- |
| `apps-hands-label-browser.test.ts` | U → `run-model.test.ts`, `run-preset-model.test.ts`: effective/retained unavailable Hands and labels. |
| `hands-section-platform-browser.test.ts` | U → `run-model.test.ts`: offered feature predicates. |
| `headset-inputs-browser.test.ts` | U → `run-model.test.ts`, `run-preset-model.test.ts`: defaults and input/model value application. |
| `headset-mouse-browser.test.ts` | U → `run-declaration-parity.test.ts`: surface/feature matrix; move cursor package assertions to `package-run-parity.test.ts`, do not delete them. |
| `live-input-browser.test.ts` | U → `run-model.test.ts`, `settings-save-state.test.ts`: optimistic fields/chips/tabs and failures. |
| `package-fullscreen-browser.test.ts` | U → `run-preset-model.test.ts`: effective fullscreen; retain Build payload checks in `package-run-parity.test.ts`. |
| `platform-slot-rollback-browser.test.ts` | U → `platform-state.test.ts`: failed press followed by surface switch. |
| `platform-slot-sync-browser.test.ts` | U → `platform-state.test.ts`: selection pairing, migration, missing choices, reload snapshot and rollback. |
| `platform-switch-browser.test.ts` | U → `platform-state.test.ts`: pending save versus refreshed project. |
| `publish-settings-browser.test.ts` | U → `run-model.test.ts`, `platform-state.test.ts`: remembered tab/surface; actual card absence belongs in a platform wiring smoke. |
| `run-effective-inputs-browser.test.ts` | U → `run-declaration-parity.test.ts`: effective snapshot/chips/preset availability parity. |
| `run-keeps-tab-browser.test.ts` | U → `platform-state.test.ts`: pin/surface/job-event matrix; request adaptation → `package-run-parity.test.ts` or a focused Node run-adapter test, not host execution. |
| `run-switch-instant-browser.test.ts` | U → `settings-save-state.test.ts`: rapid toggle ACK/failure traces. |
| `settings-run-lock-browser.test.ts` | U → `run-model.test.ts`, `settings-save-state.test.ts`: runtime locks/invalid edit/no-save; platform smoke checks disabled DOM wiring. |
| `settings-sections-locked-browser.test.ts` | U → `run-declaration-parity.test.ts`, `platform-state.test.ts`: locked/rebuild surface-section matrix and retained active feature. |
| `settings-writer-cross-field-browser.test.ts` | U → `settings-save-state.test.ts`, existing `settings-writer.test.ts`: overlapping parent/child edits and final-intent preservation. |
| `browser-run-presets-browser.test.ts` | S: Browser fields → save/apply one preset → one platform/surface switch. |
| `headset-run-presets-browser.test.ts` | S: Headset fields → save/apply one preset → one platform/surface switch; no headset launch. |
| `component-settings-browser.test.ts` | P: real card/divider/control structure; autosave and visibility permutations become unit cases. |
| `controller-mapping-browser.test.ts` | P: actual illustration menus/focus/tint; input/section eligibility becomes unit cases. |
| `field-focus-ring-browser.test.ts` | P: computed focus ring/hover. |
| `open-folder-status-browser.test.ts` | P: actual tools/preset-menu alignment, keyboard dismissal and no stray pill; state/error decisions need no combinations here. |
| `platform-drag-browser.test.ts` | P: native drag/drop hit targeting, immediate DOM placement and drag cleanup; queued saves/rollback matrix is unit-tested. |
| `platform-slot-width-browser.test.ts` | P: fonts, zoom, measured button geometry. |
| `preset-icons-browser.test.ts` | P: real click delegation opens menu. |
| `preset-menu-instant-browser.test.ts` | P: actual focus/open/close; cached-read/dismissal sequencing moves to a pure preset-state test. |
| `preset-save-browser.test.ts` | P: native dialog initial focus, keyboard guard and shared title/name widgets; validity and async field-read decisions become unit cases. |
| `run-field-layout-browser.test.ts` | P: half-column/switch-line measurements; busy completion/conditional combinations become unit cases. |
| `settings-section-order-browser.test.ts` | P: drag/tab-to-stacked DOM order/divider placement. |
| `settings-tabs-browser.test.ts` | P: focus/roles, expanded/compact mounting and keyboard routing; selection fallback matrix is unit-tested. |
| `status-chips-browser.test.ts` | P: measured fitting/overflow menu, not chip content permutations. |
| `app-cursor-browser.test.ts` | M: Mouse eligibility → unit model; retain cursor preview/layout/live UI cases outside this refactor. |
| `app-debug-panel-browser.test.ts` | M: platform capability eligibility → unit model; retain unrelated real widget/sidebar/overlay UI checks. |
| `settings-save-browser.test.ts` | M: queued Run edits/conflicts → unit model; retain explicit global-settings UI and geometry/toast wiring checks. |

Totals: **16 U + 2 S + 13 P + 3 M = 34**. Add one new `desktop-run-presets-browser.test.ts` S file and one `run-declaration-extension-browser.test.ts` fixture wiring smoke. Target after migration: **20 browser files** from this inventory plus those additions (3 platform smokes + 1 fixture wiring smoke + 13 page-only + 3 mixed/unrelated files), down from 34; no exhaustive replacement `run-declaration-parity-browser` file. This is a file budget, not permission to discard assertions. No need to migrate unrelated tests in M files. Any retained Run browser logic must have an explicit genuine-page reason; no sleeps as state-machine proof.

### Review fixes of checkpoints 1–2 (review at 581e4708)

- **B1:** Legacy records are admitted by the version-one envelope (`legacyEnvelopeProblem`, main's checks, messages
  and order); declared `constants` are written, never stricter read rules. A Headset record's stored host fields
  load and are kept unchanged (`recordOf` with `keep`). Tests: `run-presets-state.test.ts` (host fields beside a
  Desktop preset) and the classification cases in `run-model.test.ts`.
- **B2:** Admission refuses forced values outside the options, or not distinct, or of the wrong type; `defaultSource`
  on a non-switch; and empty static option lists. Test: `run-model.test.ts` (B2 table).
- **B3:** `effectiveValues` re-evaluates forced values over effective values until stable, so the result does not
  depend on declaration order. `runFields` conditions read effective values. Test: `run-model.test.ts` (B3,
  both orders).
- **B4:** `admitRunDeclaration` fills omitted declaration capabilities from the packager's earlier metadata, else its
  target's. Served `platformCapabilities`, `platformRuns` and the registry give one answer. Test:
  `platform-capabilities.test.ts` (mixed, host and WebXR declared owners).
- **F1:** A preference binding may name `manifestDefault`. Desktop and Browser Fullscreen read
  `plugins.desktop.fullscreen: true` when no preference is saved, as `appRunOption` did. Tests:
  `BASELINE_SWITCH_FALLBACK` in `run-model-baseline.test.ts` and `run-model.test.ts`.
- **F2:** The refusal texts are main's exact texts again: "A Browser run preset shows the app on a monitor" and
  "Run preset fullscreen and 2D must be true or false". The baseline holds them literally.

### Checkpoint 3 record (pure models landed)

- **Contract additions (still unreleased plugin API 1.5.0):**
  - Parameters gain `tooltipWhen` (the first holding rule replaces `tooltip`) and `live` (a switch shows the running
    app's reported value while it runs).
  - Facts gain `runReady`, `viewSwitchable`, `displayUnavailable` and `devAvailable`; `viewLocked` is removed.
  - With these, Desktop's 2D hints and locks, Browser's 2D lock, the Dev server's visibility and the disabled-provider
    exception of forced Fullscreen are declaration data, not renderer branches.
- **Headset declaration:** it lists Input, Hand ray, Controller models. That order is the base chip order; the layout
  is unchanged (dropdowns, then the switches line). It declares no Hands tab: a headset tracks hands itself, as the
  base `usesHands` rule says. Desktop/Browser Hands needs a stored `hand` input and the `handsRun` fact.
- **Undeclared platforms:** `runEntryFor` gives an undeclared host platform the Desktop host declaration. An
  undeclared packaged WebXR platform gets none (no Run values), instead of the base's Headset-shaped fields.
- **Platform state differences from base `app.js`:** each fixes a base defect, not PR #182 behavior.
  1. A press queued during a 409 rebase settles; in the base it could hang.
  2. Platform saves are per project; base `state.savingPlatform`/`queuedPlatform` are global.
  3. A failing pin release does not stop the other pins from releasing.
  Publish's default-publisher autofill stays UI wiring.
- **Destinations of the U inventory's state cases:**
  - `run-declaration-parity.test.ts`: chips, effective inputs, feature tabs and undeclared platforms.
  - `run-model.test.ts`: fields, locks, live view, display options and tab fallback.
  - `run-preset-model.test.ts`: keys, lists, Custom, Reset, Save/Duplicate, apply and retained Hands; also the
    menu's save, read and reorder decisions.
  - `platform-state.test.ts`: slot, surface, pins, platform saves and order.
  - `settings-save-state.test.ts`: queued edits, ACK rebase, conflicts, retry and rollback.
  - The per-assertion audit against each original browser file (task 3.6) completes in 6.2, when those browser
    cases are retired. Until then the browser files stay unchanged.
- **Measured fast set** (`test:run-model`, 7 files, 83 cases, browser env unset, this Windows machine): one cold
  run and five warm runs took 997 / 1033, 988, 1003, 918, 943 ms wall (median warm 988 ms), 805–884 ms in the
  runner. Pure case bodies total about 70 ms. The one HTTP-fixture case that once added about 276 ms now lives in
  `platform-order-store.test.ts`, outside the timed set (review CP3-F2).

### Migration audit (task 3.6)

Approximate state-assertion counts per browser file. "+" marks a case added by this audit. Gaps need a model decision
or a Node test, and are left to the integrator. Production modules are unchanged.

- `apps-hands-label` — 11 → parity `effective inputs leave out Hands…`; run-model `Input reads historical names…`; run-preset `applying a preset…keeps a saved Hands`, +`a preset saved with an unoffered saved Hands…`. Page: "2 selected" label, no hint. Gap: a field edit that keeps a hidden Hands is still `app.js` (`keepHand`); `applyPresetValues` already holds this decision.
- `hands-section-platform` — 7 → parity `feature sections follow the declaration…` (TABS); run-model `the settings tab shown…`. Page: Publish card absence (smoke).
- `headset-inputs` — 12 → run-model `Headset inputs are membership flags…`, +`Headset edits in the headset-inputs browser order…`, `Headset fields…`. Note: the file asserts pre-#182 checkboxes (`#act-headset-hands`, a disabled Hand ray). Base 4b62793d hides these instead. This is a stale trace; its intent is covered.
- `headset-mouse` — 20 → parity TABS; platform-state +`each shared slot shows its platform…`; `headsetPlatforms` → `headset-run-presets` HTTP (`platformRuns`); cursor packaging → +`headset-run-presets`: `a Headset build packages no cursor…`; host cursor also in `package-run-parity`.
- `live-input` — 14 → parity TABS (`Headset hands only`), BASELINE_CHIPS; run-model `the settings tab shown…`; settings-save-state `failure reverts live intent…`; run-preset apply. Page: list anchoring, Escape cancel.
- `package-fullscreen` — 4 → run-preset +`…no chosen preset is Custom`, `the app uses its chosen preset…`; BASELINE_CHIPS (an off switch has no chip). The Build payload is in `package-run-parity` (fullscreen/monitor). Page: no Build toggle.
- `platform-slot-rollback` — 30 cases × slot/saved/return → platform-state +`platform presses and writes together…`, the 30-row table that composes the selection and write reducers.
- `platform-slot-sync` — 16 → platform-state +slot table, `shared slot reads…`, `a surface lacking the slot platform…`, press×switch matrix. Page: the first frame after a switch.
- `platform-switch` — 5 → platform-state +`the pending platform choice lives in the write state…`, `platform writes: one at a time…`. Wiring: re-preview after a projects reload.
- `publish-settings` — 3 → run-model `the settings tab shown…` (no tabs remember nothing); `the surface shown follows a pin…`. Page: collapse state, card absence.
- `run-effective-inputs` — 5 → parity EFFECTIVE_INPUTS; run-preset +`a preset saved with an unoffered saved Hands…`.
- `run-keeps-tab` — 14 → platform-state `Run from Build pins…`, `pins: …`, +`Run from Build or Publish…` (no Browser, idle/job traffic, Publish). Gaps: no Node test for the server's `versionFrom` (`panel.ts` `runVersionFrom`); Run disabled on the Headset slot is an `app.js` decision, not in a model.
- `run-switch-instant` — 8 → settings-save-state +`five quick Hand ray presses…`, `failure reverts live intent…`; BASELINE_CHIPS `Hand ray`. Page: toast.
- `settings-run-lock` — 5 → run-model `runtime locks disable exactly the base switches…`. Gaps: Display/Input lock while running is the DOM-wide `lockSavedSettingsWhileRunning` (`runFields` gives `disabled: false`; the Headset declaration declares it); no-save-while-locked likewise; `fieldErrorSentence` (`app.js`) has no Node test.
- `settings-sections-locked` — 14 → platform-state `the surface shown…` (`locked Build stays`), `a surface lacking…` (`locked Build keeps the app platform`), +slot table; parity TABS; run-model tab selection. Wiring: the declaration source while packagers are unloaded.
- `settings-writer-cross-field` — 2 → settings-save-state +`Hand ray on (held), off, Controllers on…`; `settings-writer` `a queued parent removal merged…`.
- P `component-settings` — 0 Run state (UI kit/other); page: card structure. `controller-mapping` — 2 → parity TABS; rest other.
- P `field-focus-ring`, `open-folder-status`, `platform-slot-width`, `preset-icons`, `settings-section-order`, `status-chips` — page/other only.
- P `platform-drag` — 14 → platform-state order tests, +`a Run drag saved, then a newer Build drag refused…`; `platform-order.test.ts`. Page: drop placement, focus, cancelled drag.
- P `preset-menu-instant` — 4 → run-preset `only the latest background read applies…`. Page: cold click opens.
- P `preset-save` — 11 → run-preset `Save preset: …`; run-model `Input shows Refreshing…`. Page: focus, Enter guard, title widgets.
- P `run-field-layout` — 7 → run-model +`Headset Input combinations…` (Run tab = dialog); settings-save-state `acknowledge…` (busy ends at the ACK). Page: widths.
- P `settings-tabs` — 3 → run-model `the settings tab shown…`; page/other: mounting, keys, warning dot.
- M `app-cursor` — 3 → parity TABS. Gap: the Run preset menu locked while running (`app.js` 1854) is in no model.
- M `app-debug-panel` — 3 → parity TABS (Headset, module absent); `platform-capabilities.test.ts`; rest other.
- M `settings-save` — 9 → settings-save-state `prepareWrite…`, `retryBase…`, `acknowledge…`; `settings-writer.test.ts`. Gap: refusing Run while a save error is pending (`app.js` 3392) is in no model.

### Fast coverage and expected time

New tests: `run-model.test.ts`, `run-preset-model.test.ts`, `platform-state.test.ts`, `settings-save-state.test.ts`, `run-declaration-parity.test.ts`, `run-declaration-extension.test.ts`. Extend existing `run-parameter-summary.test.ts`, `platform-order.test.ts` and settings-writer Node tests instead of duplicating them. Checkpoint 3 creates the first five new suites; checkpoint 6 adds the declaration-only extension suite and extends the fast script, so no checkpoint command names a file that has not landed yet. All live under `packages/control-panel/test/`. Expected assertions are literal baseline cases copied from the sources above, including older failing traces, not values generated by the new model itself.

Add a documented `test:run-model` script to `packages/control-panel/package.json`, initially running the five available new test files plus existing `run-parameter-summary.test.ts` and `platform-order.test.ts` via `node --test --test-concurrency=2`; checkpoint 6 appends `run-declaration-extension.test.ts` for eight files in the final set. Use no `XRB_TEST_BROWSER`, JSDOM, server, subprocess compiler, installation, filesystem or sleeps. Test inputs supply IDs/time/ACK/failure order. The model dependency graph itself must not read DOM/environment/IO at import time; add `run-model-boundary.test.ts` as a separate Node import/dependency check outside the timed pure set. Existing filesystem/HTTP tests are deliberately outside the millisecond unit set.

**Expected timing, not measured evidence:** 50–500 ms aggregate pure test bodies (individual cases normally below 5 ms); approximately 0.5–2 seconds including Windows Node startup/test-runner overhead for the eight-file command. Implementer must publish measured file/case counts and median of five warm runs plus one cold run on the same machine, without browser/device processes. Treat timing as a reported budget, not a brittle loaded-CI wall-clock assertion. If the set exceeds the budget, find IO/import/startup costs before adding sleeps or reducing cases. CI discovers these ordinary `*.test.ts` files in its existing control-panel shards.

### Parity and thin wiring

Capture independent merged-base expectations before replacing consumers, then replay them as table-driven production-model unit cases after extraction, retaining the same expected answers. Desktop covers monitor/3D display, inputs/unavailable Hands, forced fullscreen, runtime locks, reset, Custom, payloads and feature ownership. Browser covers monitor-only Display, retained hidden inputs, independent presets, Fullscreen/2D and Dev server exclusion. Headset covers all four input combinations, Off-first models, conditional ray/models/tabs, Build preset/Custom and unsupported Run. Undeclared host/web fixtures cover unchanged target defaults/capabilities. Also cover selected slot first-frame data, fallback without overwrite, old-key read-only migration and queued-save/rollback event combinations.

Keep one happy path per platform covering rendered fields, one preset save/reload/apply, and one platform/surface switch. Add one declaration-only fixture wiring case with a new switch and dropdown: their declaration alone must yield fields/modal, real server-backed persistence, restore, Custom after edit and correct chips. The same fixture has exhaustive pure tests, and removing either declaration entry must fail. No renderer/modal/store/chip edits may accompany these extension entries. This proves generic plumbing, not arbitrary device runtime execution.

Run the four wiring files explicitly with `XRB_TEST_BROWSER` set; a skipped browser case is not acceptance. Add a bounded step to the existing Windows browser-capable `public-build` job in `.github/workflows/ci.yml`, using installed Chrome/Edge selection and a short owned `XRB_TEST_ROOT`, not another broad browser lane. Preserve existing gate steps. Page-only files run locally only when their UI seam changes; do not repeat all 34 original browser suites for every logic edit.

## CI-critical commands and boundaries

Read the current `.github/workflows/ci.yml`, root/package scripts and `docs/ci-build-gates.md` after merging; these commands are source-pinned to the inspected branch, not assumptions that CI ran them. **Planning update runs validation only. Implementation runs only targeted changed-area tests; the broad commands here describe CI, not authorization for a full local suite.**

| Check | Command / constraint |
| --- | --- |
| Types | `pnpm check:types`; pinned TypeScript 5.9.3 strict no-emit. Include new JS declarations and public types; add the separate API type-fixture command from checkpoint 1. |
| Names | `pnpm check:names` or exact CI `node tools/name-guard/name-guard.mjs check`; core has only neutral identities, never private/vendor names copied from outside sources. |
| Module boundaries | `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs`; add public exports/dependencies before cross-package use. No source-path escape/allowlist exemption. |
| Prerequisite pin | `node --test packages/control-panel/test/prerequisite-producer.test.ts`; producer source fingerprint and audited resources must agree. This UI refactor should not change native/host recipe inputs; do not auto-refresh a failed security pin. |
| Public build/leak gate | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`; every PR including drafts/docs runs this actual Desktop/source ZIP + planted-leak fixture, not a native host build. |
| Embedded boundary fixture subset | `node --test --test-concurrency=1 packages/control-panel/test/native-build.fixture.ts packages/control-panel/test/embedded-workflows.fixture.ts packages/control-panel/test/service-artifacts.test.ts packages/control-panel/test/package-staging.test.ts packages/control-panel/test/project-provider-settings.test.ts packages/control-panel/test/cache-maintenance.test.ts`; use short owned scratch below when applicable. |
| Embedded full CI lane (reference only) | `pnpm test:embedded --workspace=.artifacts/embedded-boundary-ci`, with installed-browser env for owner UI checks; operates on writable isolated snapshots, not public/private source roots. Locally run only Headset declaration/affected owner cases, not this full lane by default. |
| Node job (reference only) | After frozen root install, types, CEF-free mesh-supervisor preparation and `corepack install`, CI runs `pnpm --filter @xr-build/panel-bootstrap test` alone, then `pnpm -r --no-bail --if-present --filter '!@xr-build/control-panel' --filter '!@xr-build/panel-bootstrap' test` with `XRB_WORKFLOW_HOME` set to its checked workflow copy. Do not replace these jobs with the fast subset. |
| Control-panel shards (reference only) | From `packages/control-panel`, `node --test --test-concurrency=2 --test-shard=N/4 "test/**/*.test.ts"` for N=1..4. Existing package test is the same command without `--test-shard`. New Node files must be discoverable without special browser env. |
| OpenSpec/body | `delivery openspec validate run-parameter-declaration --type change --strict --no-interactive`; then shared `delivery check-body` prepublication, and final-mode validation at the implementation's final outcome. |

Test storage: run affected public/embedded fixtures through `pnpm test:focus`, which uses the workflow's `DELIVERY_SCRATCH` (otherwise the repository's documented fallback) for one owned run and removes it afterwards; `--keep` retains it for debugging. Do not invent a scratch root. Use `XRB_BUILD_GATE_REPORTS` for retained gate diagnostics if needed.

Focused browser command after files exist:

```bash
XRB_TEST_BROWSER="C:/Program Files/Google/Chrome/Application/chrome.exe" pnpm test:focus -- --test-concurrency=1 packages/control-panel/test/desktop-run-presets-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/run-declaration-extension-browser.test.ts
```

Fixture servers bind disposable loopback ports (prefer 0), never the existing panels. Stop every owned browser/server before reporting. No need for private `.xrbuild`, devices, native host rebuilds, full local suite or polling CI for this change.

## Risks / Trade-offs

- [Generic model disguises platform-specific adapters] → declaration-only fixture IDs unknown to core, review removal of original factories/lists and zero platform-name checks in generic paths.
- [Fast tests merely mock app.js instead of testing production logic] → renderer/server import the same pure modules; import graph checks and immutable deterministic event traces, not fake DOM integration.
- [Browser reduction loses integration coverage] → case-by-case inventory migration map, preserved Node HTTP/filesystem cases, three explicitly executed platform smokes, fixture wiring smoke and real-page geometry/focus/drag cases.
- [Client/server schema or owner drift] → one validated registry/evaluator, owner-bound mutation admission and no request-supplied schema.
- [State lost or stale failure undoes newer intent] → literal old-format snapshots, parent/child and ACK rebase traces, distinct press/switch identities, confirmed state and per-project effect fences.
- [Timing claim becomes flaky CI gate] → report measured warm/cold timing separately; no loaded-runner stopwatch assertions or less coverage to appear fast.

## Migration plan and fresh-context review

1. Hold for the coordinator's PR #182-on-main notification, then merge main first as stated at the top. No other PR is a prerequisite. Reconcile finalized specs without overwriting existing scenarios.
2. Capture merged-base independent expectations and reconcile the inventory if source moved. Follow checkpoints 1–6, keeping tests/docs with each and public export/owner boundaries intact.
3. Add model equivalents before removing any browser combinations; keep the old browser coverage through extraction until the thin consumers actually use those models. At checkpoint 6 retire the duplicate browser cases after wiring and platform/fixture smokes pass, keeping HTTP/filesystem integrity tests. No read-time data migration or discovery writes.
4. Revert code commits on failure, not user data. Existing built-in formats remain unchanged; new owner-qualified plugin records may be unavailable to older code and must not be silently deleted. New-record downgrade compatibility is not promised.
5. Fresh-context review completed for this plan: route ownership, module ownership, prior decisions, exact code entry points, default/visibility rules, test-file migration, failure traces, CI commands and absent hardware evidence are all written here. Internal helper names/organization may be refined without changing these boundaries. Source drift after the prerequisite merge must be recorded with exact function/test differences; genuine new scope or an oversized checkpoint requires a plan update, not guessing from a missing conversation.
