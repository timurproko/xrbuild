# Design

**Base precondition met: PR #182 (a8d02cf3) and PR #191 (14e108fc) are on main and merged into this branch; implementation is released. #191 landed the declaration foundation and the Headset packager's own declaration, but not the page migration; the page still uses its earlier Run fields while a parallel change migrates them.**

## Start here

### Goal, in the person's own words (2026-12-12)

> “we don't need the embedded option at all, since I don't need framed apps - they do not support hands; when a framed app opens it shows no support for hands, and I need hands. So drop the framed/embedded options: it is always immersive, no option needed; always not embedded, no option needed; so the app needs to be published. We can make a better publishing workflow later.”

> “we still need the run presets, since it can be hands or controllers, realistic or not, or other options later - so do this PR after 182 and 191 land, and on top make headset run in immersive.”

### First command and prerequisites

From the existing task checkout, the implementer's first command is:

```bash
cd C:/Users/tprokopiev/.treehouse/xrbuild-cbafe8/11/xrbuild && delivery update && git status --short --branch && git fetch origin main
```

Load the current shared change-delivery and openspec-apply-change skills. Continue branch `refactor/headset-online-immersive-only` / PR #192; do not make a competing PR. Inspect `gh-axi pr view 182 --fields state,mergedAt,mergeCommit` and the same for 191; both merge commits must be ancestors of fetched `origin/main`. If either is absent or implementation has not been released, stop. Once released, with a clean task branch, run `git merge --no-edit origin/main` **before editing implementation**. Do not merge either feature branch instead. Resolve plan/spec overlap by preserving the prerequisites' scenarios, not by restoring this old base over them.

The planning base is main `802ef177700e8b3308954eb84cd283157960666b`. Inspected prerequisite heads: #182 `4b62793d74a6558a20b673abba317456f048fa3d`, #191 `a5e64595fd87be2c6b1d7ded6a6fa466f3e4e6e7`; both were open when this handoff was written. These are provenance, not the future implementation base.

- **PR #182 — panel UX:** supplied shared Run/Build platform slots, Headset Run presets and conditional mapping tabs, instant switches/chips, consistent field/modal layout, compact project tools and no lower Publish settings card. The protected behaviors are enumerated below; no discussion is needed to recover them.
- **PR #191 — Run declaration refactor:** planned one optional versioned data-only platform declaration, validated browser/server registry, generic bindings/defaults/conditions/preset projection/summaries and feature tabs, including the public Headset packager. It was still plan-only at inspection. Use its actual merged implementation; do not invent function names for it now or rebuild its pre-refactor field factories. It does not own selectable Headset content/startup policy.
- **PR #190 — closed Embedded/start-mode experiment:** did not establish a working Embedded immersive device launch. Its findings and rejected alternatives are copied below. No code, bundle, report folder or discussion from that work is required or should be imported.

### Decisions already taken; alternatives dropped

1. Headset is always Online + Immersive; delete the local execution implementation, not just its UI. No Embedded, Framed, Start in or startup choice in fields, presets, chips, persisted output or target input. Legacy Embedded values are ignored without errors or read-time writes; explicit saves drop only that obsolete Headset choice.
2. Keep the existing Online packaging-library TWA generator/helper launcher. It already works. A hand-authored replacement launcher, local HTTP content server, notification permission and bundled start-policy admission are not needed.
3. Keep the Run declaration/preset machinery and Hands/Controllers, model style, ray and LEFT/RIGHT mappings. Fixed packaging policy is separate metadata, not a Run parameter.
4. Build requires a current published HTTPS app. Missing or stale publication gets an existing-style Go to Publish action; no auto-publish, new dialog or improved publishing workflow in this PR.
5. Keep the checked source archive inside the APK. “No Embedded” means no local built-app execution, not deleting source-export content, hidden-file checks, signing or final APK verification.
6. Desktop/Browser/Station, recorder, private workspace and ports 5192–5195 are out of scope. Use disposable port 0 servers; stop owned processes before reporting.

### Read these named seams first

Paths/functions below exist on the planning base unless explicitly marked #182 or planned. After merging prerequisites, locate the same responsibilities in the new declaration implementation; line numbers are intentionally not used.

| Read order | File and named seam | What it establishes |
| --- | --- | --- |
| 1 | `README.md`; `docs/packager-setup.md` (Pipeline target contract); `docs/development.md` (Module boundaries); `docs/ci-build-gates.md` | Product workspace, frozen inputs, public API and CI boundaries. |
| 2 | `packages/control-panel/ui/pages/app.js`: `packageAction`, `syncBuildButton`, `renderDetail`, `saveEmbed`, `shownPackageEmbed`, `publishFromPage`, `startPublicationJob`, `currentRunValues`, `runPresetOptions` | Build gating/Embedded toolbar, Publish requests and selected Run snapshot. #182 adds `headsetRunFields`/updates `runOptionFields`; #191 replaces field factories with declarations. |
| 3 | `packages/control-panel/ui/shared/models/package-embed.js`: `packageEmbedded`, `packagePublicationReady`, `withPackageEmbed`; `packages/control-panel/src/package-embed.ts`: `packagePublication` | Current default is embedded on every platform; “ready” checks only live status/slug, not source/settings freshness. |
| 4 | `packages/control-panel/src/panel.ts`: `packageBuild`, `preparePackageBuild`, `packageRun`, `packageRunInputs`, `publish`, `preparePublish`, `publicationApp`, `effectiveSelection`, `appControllerMapping`, `publicationOf`, `projectRoute` | Both early and job-time package admission, preset resolution, page stamping and publisher status. Current Publish body has version/revision only; selected Build preset must not be lost remotely. |
| 5 | `packages/control-panel/src/server.ts`: `describeProject` and `route` dispatch to `Panel.projectRoute` in `src/panel.ts`; `src/publishers.ts`: `PublisherStatus`, `PublisherReleaseCatalog`, `publicationUrl` | Project response/UI readiness and trusted canonical destination/live release identity. |
| 6 | `packages/control-panel/src/packagers.ts`: `Packager`, `PackagerBuildOptions`, `TargetBuildOptions`; `src/build-pipeline.ts`: `prepareDeliveryWithReviews`, `buildDelivery`; `src/package-staging.ts`: `resolvePackagerInputs`, `stageResolvedInputs` | Pipeline currently normalizes embed back to true and copies it into portable target input; fixing the plugin alone is insufficient. |
| 7 | `embedded/plugins/platform-headset/packager/src/packager.mjs`: `createPackager` object's `prepareBuild`, `prepare`, `build`, plus `launcherRoute`/`serveIcon`; `src/mobile-build.mjs`: `buildApk`, `twaManifestData`, `embedAssets`, `configureAssetPackaging` | Actual APK generator, Online/Embedded branch, prepared native tool, signing and inventory. |
| 8 | Same owner `src/embedded-webview.mjs`: `createEmbeddedProject`; `src/install.mjs`: `installLibrary`; `src/toolchain.mjs`: `toolchainSteps`, `toolchainDescriptor` | Dead WebView template, dual cache warmup and `embeddedWebViewVersion` readiness to remove. |
| 9 | `packages/control-panel/src/run-presets-state.ts`: `readRunPresets`, `mutateRunPresets`, `runPresetValues` (#182 adds `withRunPresetValues`); `ui/features/apps/run-presets.js`: `sameRunValues`, `runValues`, `mountRunPresets`; `ui/shared/models/headset-inputs.js`: `headsetInputs` (#182 adds `headsetRunValues`); `ui/shared/models/platform-declarations.js` from #182 | Compatibility anchor only; use #191's merged generic evaluator/projection rather than copying these old key lists. |
| 10 | `packages/control-panel/src/hand-policy-document.ts`: `handPolicyDocument`; `src/controller-mapping-document.ts`: `controllerMappingDocument`, `stampedControllerMapping`; `src/controller-mappings-state.ts`: `resolveAppControllerMapping`, `schemaRevision` | Inputs/models/ray and resolved mapping bytes stamped into the published page. |
| 11 | `packages/control-panel/src/embedded-inputs.ts`: `buildInventory`, `inputHash`; `src/embedded-project-output.ts`: `effectiveInputFingerprint`, `effectiveProjectOutput`; `src/source-staging.ts`: `prepareSourceDelivery` | Reusable byte-inventory/closure concepts. `effectiveInputFingerprint` requires a working embedded project: do not call it blindly for ordinary user apps. |
| 12 | Headset `packager/test/{headset.test.mjs,core-pipeline.test.ts,apk-assets.test.mjs,install.test.mjs,launch-contract.test.mjs,platform-source.ts}`; `packages/runtime/src/webxr.ts`: `wantsAutoEnter`; `packages/runtime/test/runtime-webxr.test.ts` | Existing synthetic source/APK fixtures and runtime XR-entry contract. |

### Device findings copied into the plan

The working baseline is main's **Online** generated TWA: launcher is the browser-helper `LauncherActivity`; it opens the published **HTTPS** page with `?app-xr=enter` in the headset browser's `WebXRCustomTabActivity` **inside its own task**. Preserve this, not just the URL string. Main's Embedded build is a plain Android WebView: framed, no demonstrated XR or hands.

In the closed experiment an extra launcher opened the browser in a new task and never finished; the tab died during creation and the remaining activity was the empty window. A later same-task attempt opened the browser, but `http://app-<nonce>.localhost` was rejected by origin verification as neither HTTPS nor plain localhost, and TWA verification exited. Literal localhost immersive operation remained unproven: one try was blocked by the headset's room-position system UI; another first launch moved focus away before browser startup. A new notification permission request was a plausible cause of that dark launch, **not proven**. Available captured logs had no launch/browser/crash lines adequate to settle it; absence of a crash was not success evidence.

Consequences: do not reproduce the experiment, add adb diagnostics to the person's steps or infer localhost support. The same-task custom launcher idea would matter only if replacing the generator, which this plan does not do. Embedded asset streaming/byte ranges, bundled startup-policy checks and notification permission are irrelevant. No diagnostic launch fixture from the experiment may land. The final device check uses a normal app only.

## Decisions and implementation shape

### Fixed packaging policy and legacy data

Add optional packager metadata for a published-only content policy, separate from `run`; absence preserves existing selectable behavior for other targets. Validate/serve it through packager discovery and project/plugin responses. Do not add a renderer branch by the string name Headset when policy data suffices. Normalize the **resolve-time** pipeline context to online, but omit the obsolete embed member from published-only portable/legacy target input and internal Headset build options. Shared boolean support for other platforms remains.

Delete Headset Embedded toolbar/persistence/projection, `embedded-webview.mjs`/its test, local-origin selection, built-app asset copying, dual-template warmup and embedded-version setup gate. Leave old installed cache files and unknown config values alone. Retain the current generator options/versions, `launcherRoute` HTTPS restrictions, icon-only ephemeral loopback server, source assets, no-op asset-ignore pattern `!.`, signing identity lifecycle and post-signing CRC/SHA-256 membership checks. Source files are archival, never served as app content.

### Publication states

**Simplified after review (2026-12-12):** the input-fingerprint freshness check had four blocking defects, and an Online package only opens whatever is live at its URL, so "changed since publishing" is a reminder, not a correctness need. It was removed; Build > Headset has two states.

| State | Build > Headset |
| --- | --- |
| No live publication (never published, not live, no usable route) | Disabled; “Publish this app before building for Headset.” + **Go to Publish**. The server refuses a direct Build with 409 before any job. |
| Live HTTPS publication | No publication warning; Build packages the launcher for that URL, subject to tools/signing/job gates. |

The state is the publication status the panel already knows for the Publish tab (`packagePublicationReady` in `ui/shared/models/package-embed.js`; `packagePublication` in `src/package-embed.ts` at Build admission). No new store, receipts or status route. Use the existing inline help style, text-button action and disabled-button wrapper/tooltip; the action opens the same app's Publish tab and starts no job. A non-HTTPS route cannot enable Build. **Deferred** to the later publishing-workflow work: warn when the published page is older than the local source.

### Actual Run propagation

Use #191's generic binding/effective-value path for both Publish and Build. Send the existing selected preset reference or Custom snapshot through the Publish request (validated/resolved server-side), without adding settings UI on Publish. Resolve mapping IDs to bindings/revision before stamping. `publicationApp` must stamp the exact values/mappings in the page actually passed to the publisher; stamping only unused local built assets is insufficient. Do not add query parameters or override remote settings in a new launcher. The canonical launch URL plus existing XR-entry request stays unchanged.

## What this PR delivered / what remains

**Delivered here (PR #192):** checkpoint 1 (Headset packages only the existing Online immersive launcher; Embedded removed from UI, storage projection, target input, WebView code and setup) and checkpoint 2 in its simplified two-state form (Build > Headset refused without a live publication, with one line and Go to Publish in `ui/pages/app.js` `packageAction`; server refusal in `src/panel.ts` `packageBuild` via `packagePublication`). The freshness fingerprint, receipts and `package-publication-status` route were built, reviewed, and removed (see “Publication states”).

**Remains, for a follow-up pull request (checkpoint 3), self-contained:** Publish does not yet carry the Headset Run choice. The Publish tab switches the app to its Run platform (`useRunPlatform` in `ui/pages/app.js`), so `preparePublish` resolves `effectiveSelection(m, 'webxr')` without Headset values (`isHeadsetBuild(m)` is false) and stamps none into the page. Send the Headset Build choice with Publish, resolve it on the server as Build does (projecting the saved Headset platform settings, since the app is on its Run platform when it publishes) and stamp it into the published page. Use C3 and the common test environment above. The tasks below are verbatim from the original plan; their freshness parts (receipts, “matching Build admission”, “requires republish”) no longer apply after the simplification. Also carry here any FOLLOW-UP review findings on PR #192.

### 3. Declared Headset Run presets and mappings reach the launched page

- [ ] 3.1 Pass the existing selected Headset preset reference/Custom snapshot in `ui/pages/app.js` `publishFromPage`/`startPublicationJob`, accept it at `src/panel.ts` `projectRoute`'s Publish action, and resolve via the merged declaration bindings in `src/panel.ts` `preparePublish` just as Build does. Extend `test/headset-publication.test.ts` for Custom/saved/missing-or-stale preset handling; no additional Publish settings card or unchecked raw settings are accepted (C3).
- [ ] 3.2 Use `src/panel.ts` `publicationApp`/`appControllerMapping` and existing `src/hand-policy-document.ts`/`src/controller-mapping-document.ts` stamping to put effective values and resolved mappings in the actual page passed to the publisher. Extend `test/headset-publication.test.ts`, `test/headset-input.test.ts` and `test/controller-mapping-document.test.ts` to inspect published bytes and matching Build admission; changed binding revision under the same ID requires republish (C3).
- [ ] 3.3 Preserve the merged generic declaration/preset renderer/store, Input defaults, Off-first models, conditional ray/model fields, LEFT/RIGHT visibility and active-tab fallback, Custom/reset/chips and instant rollback. Extend `test/headset-run-presets.test.ts`, `test/headset-run-presets-browser.test.ts` and #191's declaration parity fixture with literal expected values and reload/preset switches; run C3 and affected `test/run-switch-instant-browser.test.ts` without weakening baseline expectations.
- [ ] 3.4 Update Headset input documentation in owner `README.md` and `docs/controller-mappings.md` where propagation wording changes, keeping all existing mappings/input semantics; reconcile the `platform-targets` delta against merged prerequisite specs, especially “existing Embedded controls” → non-Headset, preserving scenarios. Verify docs match publisher-page assertions and pinned strict delta validation.
- [ ] 3.5 Run strict types/names, module-boundary, prerequisite producer/resource pin and public-build fixture checks listed in design.md against the completed implementation. If shared `ui/design-system/design-system.js`/CSS changes alter setup resources, review exact generated bytes and update only affected `src/prerequisite-resources.ts` audit triples with rationale; keep native producer pin unchanged. Record targeted results, optional skips and remaining device acceptance; validate PR body/final delta, not the full local suite.

### Final person-only device acceptance

After the follow-up's implementation and automated verification, use **one normal UI Kit app** (`embedded/projects/core/ui-kit/app.json`, through its ordinary selected writable workspace) with Hands enabled: Publish, Build for Headset, install APK and open it. It must open straight in immersive XR with hands. No diagnostic app and no adb requirement beyond installation. Record this at the very end; do not invent a result or delay code-completion ticks for device evidence.

## Checkpoints and done criteria

Review constraints carried forward from #191's approved plan: a declaration-only switch/dropdown fixture must still work without renderer/modal/store/chip edits; do not reintroduce per-platform factories or key lists here. Preserve independent before/after expected outputs and report existing fixture failures separately, rather than weakening them. #192 had no code-review submissions/findings at this handoff; the concrete traps above/below are inspection findings, not claims of a completed implementation review.

Keep these three checkpoints in PR outcome order; tests/docs land with their own checkpoint. Test commands below are named C1–C3; all are run from repository root with the common environment. Planned new test filenames are explicit, not claims they exist already.

### Checkpoint 1 — fixed target and dead-path removal

Done: Headset has no Embedded field/chip/store projection/target input; old true/false/absent values load without writes/errors; non-Headset behavior is unchanged; only the Online generator remains, with checked source but no executable app assets. Setup no longer needs/warmups the deleted template. Keep signing keys/locks, cancellation and artifact readback tests.

C1:

```bash
node --test packages/control-panel/test/package-embed.test.ts packages/control-panel/test/packagers.test.ts
node --test packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts packages/plugin-api/test/inventory.test.ts
node --test packages/control-panel/test/package-embed-browser.test.ts packages/control-panel/test/package-embed-busy-browser.test.ts
node --test embedded/plugins/platform-headset/packager/test/headset.test.mjs embedded/plugins/platform-headset/packager/test/install.test.mjs embedded/plugins/platform-headset/packager/test/core-pipeline.test.ts embedded/plugins/platform-headset/packager/test/apk-assets.test.mjs embedded/plugins/platform-headset/packager/test/launch-contract.test.mjs
node --test --test-name-pattern="start address" packages/runtime/test/runtime-webxr.test.ts
```

Extend `launch-contract.test.mjs` with generated Online manifest/helper activity/own-task expectations captured from merged main, not a fake successful packager receipt. Existing test **headset-generated start URLs request the runtime XR-entry contract** pins `?app-xr=enter`; runtime test **the start address ?app-xr=enter asks for auto-enter; other pages wait for Enter** pins `wantsAutoEnter`. Where actual generation needs explicitly provisioned optional tools, label the extra generation check optional/unrun rather than pretend synthetic classes prove device behavior. Update README, docs/packager-setup.md and Headset README/DEVELOPMENT and the delta to remove Headset local-execution promises, not source archive guarantees.

### Checkpoint 2 — live publication guard

Done (simplified): the two states, action navigation and server refusal of direct requests match “Publication states”; Desktop/Browser/Station Embed behavior is unchanged.

C2:

```bash
node --test packages/control-panel/test/package-embed.test.ts packages/control-panel/test/packagers.test.ts
node --test packages/control-panel/test/headset-publication-browser.test.ts packages/control-panel/test/package-embed-browser.test.ts
```

### Checkpoint 3 — declaration/preset parity and real page stamping

Done: Custom and saved selected presets/mappings reach the published page and match the package receipt; no new option; protected fields/tabs/chips/layout/rollback remain. Execute fresh server-backed reload and selected-preset changes; don't compute expected UI values from the same evaluator under test.

C3:

```bash
node --test packages/control-panel/test/headset-publication.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/controller-mapping-document.test.ts packages/control-panel/test/headset-input.test.ts
node --test packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/run-declaration-parity-browser.test.ts packages/control-panel/test/run-switch-instant-browser.test.ts
```

The Headset preset/switch tests come from #182; declaration parity comes from #191 (confirm final filename after merge). Add explicit publisher-page assertions in Headset-publication tests, update controller docs/Headset input docs where necessary, and run the cross-cutting gates below. If a baseline fixture already fails, report it separately; don't weaken expectations or call a skipped browser test a pass.

## CI-critical checks and Windows test environment

Read current `.github/workflows/ci.yml` and package scripts after merging; below is the planning-base inventory. Use Node 24 (CI), root pnpm 9.15.9 through Corepack and frozen locks; no global optional Android tools or private credentials.

For **targeted local checks**, set `XRB_CORE` to this checkout and `XRB_PLUGIN_API` to its published filename (owner tests use it to resolve public entries):

```bash
export XRB_CORE="$(pwd -W)"
export XRB_PLUGIN_API="$XRB_CORE/packages/plugin-api/index.ts"
export XRB_TEST_BROWSER='C:/Program Files/Google/Chrome/Application/chrome.exe'
```

Run fixtures through `pnpm test:focus -- <files>` (and native checks through `pnpm native:check`): they use the workflow's short `DELIVERY_SCRATCH`, otherwise the repository's documented fallback, for one owned run that is removed afterwards (`--keep` retains it). Do not invent an output root or drive alias. Avoid the deep pooled checkout path: source-export/embedded installs append long nested node_modules paths and can hit Windows path limits. Test-only state must not enter product `embedded/`, user `.xrbuild/` or signing folders.

| Check | Exact targeted command / CI implication |
| --- | --- |
| Strict production types | `pnpm check:types` (TypeScript 5.9.3 exact pin). Root check does not enroll embedded/private TS. |
| Names | `pnpm check:names`; no new proprietary names, author paths, credentials or AI attribution in core artifacts. |
| Module boundaries | `node --test tools/module-boundaries/scan.test.mjs tools/module-boundaries/entries.test.mjs`; use published package exports plus declared workspace dependencies, not cross-owner `src/` or `test/` imports, API source path guesses or new scanner waivers. |
| Prerequisite pins | `node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts packages/control-panel/test/prerequisite-foundation.test.ts`. `src/prerequisite-producer.ts` pins native sources/recipes; `src/prerequisite-resources.ts` pins bundled shared setup JS/CSS plus marker count/positions. Changes to shared styles/components can invalidate the latter even for Headset UI. Review exact changed bytes/identifiers and refresh only the affected audited resource triples with a review note; don't blindly replace a hash or weaken checks. This PR should not change the native producer pin. |
| Public build/leak gate | `pnpm test:focus -- --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`; requires frozen root dependencies/Corepack. Runs every PR including drafts/docs-only; actual Desktop/source ZIP and extracted rebuild checks, fixture native payloads, no headset/device certification. Diagnostics: `XRB_BUILD_GATE_REPORTS`. |
| Embedded public boundary (CI integration reference, not a full local run request) | `pnpm test:embedded --workspace=<validation workspace inside a managed test run>`; `tools/embedded/embedded.ts` copies/installs/builds/tests a fresh public snapshot, leaves product source read-only and requires a writable workspace. There is **no --filter flag**. Use C1's named owner files locally rather than running this whole lane. |
| Node tests job (CI only; do not run the full suite locally) | After root frozen install, `pnpm check:types`, Corepack cache bootstrap and its small mesh-supervisor fixture build, CI runs `pnpm --filter @xr-build/panel-bootstrap test`, then `pnpm -r --no-bail --if-present --filter '!@xr-build/control-panel' --filter '!@xr-build/panel-bootstrap' test` with `XRB_WORKFLOW_HOME` pointing at a separate workflow checkout. Control panel uses four shards: from `packages/control-panel`, `node --test --test-concurrency=2 --test-shard=N/4 "test/**/*.test.ts"` for N=1..4. |
| OpenSpec/delivery | `delivery openspec validate headset-online-immersive-only --type change --strict --no-interactive`; `delivery check-body --body-file <local-PR-body-file>` (and --final only at last outcome). Use shared pin, not global openspec (machine global 2.1.1 differed from workflow pin 2.3.0 at planning). |

Root core and embedded are **separate pnpm workspaces**: never enroll `embedded/` in core globs or use private packages to fix a missing dependency. Embedded tool/library dependency changes require their own pinned importer/lock coherence. The public plugin API's exported surface/types must remain compatible; if packaging policy needs a public addition, update its owning declarations, inventory/type fixtures and docs, not an internal import. Drafts skip ready-only Node/embedded jobs; a skipped job is not successful runtime evidence. Native host build is nightly/manual only, not a normal PR gate.

## Concrete traps and protected behavior

- `buildDelivery` writes `embed: staged.embed !== false`; `package-staging.ts` similarly normalizes `embed` and delivery context. Merely deleting the plugin checkbox resurrects the default local path/input. Trace the full resolver → staged input → target boundary and assert the Headset input has no member.
- `launcherRoute` rejects credentials, queries/fragments, percent/backslash/whitespace and non-HTTPS, then preserves the canonical route/trailing slash. Do not broaden it to accept localhost or invent a second site. `serveIcon` is a build-time icon-only server; it is **not** the rejected content server.
- “Embedded source” in `needs.source`/`embedAssets` is still required. Online must keep hidden/underscore/hash-import source bytes and CRC/hash verification; delete only executable `assets/app` expectations from mixed fixtures. Do not remove all APK asset tests.
- Input choices alone are insufficient: #182's Build preset may differ from app manifest, Publish currently uses its own snapshot, and mapping bindings can change without changing the mapping ID. Compare normalized effective values/resolved bindings, not IDs, preset names or timestamps.
- Publication status/canonical route and release catalog are distinct; a requested release or same version string is not proof of live content. Missing legacy evidence requires republishing; no read-time storage migration. Non-HTTPS local publisher can be useful elsewhere but cannot produce this Headset launcher.
- Old manifests use strings for `plugins.<platform>.embed`; absence formerly meant true. Ignore all old Headset spellings in effective settings, strip on explicit save only and preserve unrelated plugin identity/settings and inactive Run values.
- Optional browser tests skip without `XRB_TEST_BROWSER`; owner tests need `XRB_CORE`/`XRB_PLUGIN_API` and short scratch. Do not count skips as validation or run tests directly in product embedded folders that install/build in place.
- Shared CSS/setup helpers are audited native prerequisite resources. A seemingly harmless UI change can break unrelated public build gates; use existing components, then run prerequisite pin checks.

**Must not change:** retain #182's delivered baseline below; its PR explicitly marks platform geometry/dragging, menus, modal/input behavior, preset naming and controller-art interactions as owner-verified, while the other items are delivered regression guarantees. The UI has direct-label naturally centered platform tabs (6px vertical/12px horizontal padding, normal 36px height), immediate drag order and background-save rollback, one shared Run/Build order/selected slot (Browser paired with Station), Browser/Station minimum natural label width without hidden measurement markup; three-dots upper project tools while lower gear remains, right-aligned menu with first folder action and no Opening pill; immediate identical Run/modal fields, half-row dropdowns followed by left-packed switches, Input's plain anchored checkboxes, Off-first models, conditional ray/model fields, enabled-visible-only boolean chips; Headset Play disabled before preparation while other existing Run targets work; Headset Build RUN/conditional LEFT/RIGHT/UI KIT with one clean header icon and no loose controls; hidden active feature tab falls back to RUN; mapping None first, approved controller outline/tints/menu toggles; Save preset title/empty new Name/trimmed-name guard; fast repeated switches keep last intent and roll back on failure; Dev server absent from presets/comparison/chips; Publish has no lower settings card; DEBUG only on declared overlay-capable platforms. The only intentional removal is Headset's Embedded choice/path. #191's generic declarations, defaults, old wire/preset/preference shapes, revision/locking/atomic writes, unavailable-record preservation and no-write-on-read guarantees also stay intact.

## Final acceptance and rollback

Only after implementation/automated checks, ask the person for **one normal UI Kit app** (`embedded/projects/core/ui-kit/app.json`, through its ordinary writable selected workspace): Hands enabled, Publish, Build for Headset, install APK, open it; it must open straight in immersive XR with hands. No diagnostic app and no adb requirement beyond installation. Record that result at the very end. Synthetic APKs cannot establish it.

Rollback code without deleting old project state, caches or signing identities. Store/release signing and improved Publish workflow remain separate follow-ups. All facts needed for implementation are in this change; no external task folder is an input.
