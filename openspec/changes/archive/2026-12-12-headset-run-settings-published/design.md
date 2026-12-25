# Design

## Start here

**Base:** reconciled with `fb3a5d46` on main (#200 `587cc337`, declaration-owned preset menus; #201, capture coordinator), merged after implementation `d70f034f`. The original planning base was `a97f8fb2` (#192), with #191 and #197 already merged. The `platform-targets` delta remains additive: preserve main's updated Shared platform Run declaration requirement and all its preset-lifecycle scenarios unchanged. Read `openspec/changes/archive/2026-12-12-headset-online-immersive-only/design.md`, especially device findings and remaining checkpoint 3. This is that single remaining outcome, not a launcher redesign.

**Named seams, in order:**

| Files / functions | Observed role and intended use |
| --- | --- |
| `embedded/plugins/platform-headset/packager/src/run-declaration.mjs`: `RUN_DECLARATION`; `ui/shared/models/platform-declarations.js`: `PLATFORM_SLOT_MAPPING`; `src/run-presets-state.ts`: `readRunPresets`, `runPresetValues`, `withRunPresetValues` | Defaults/bindings and existing Headset record shape: Hands and Controllers on, Hand ray off, Realistic models. Reuse checked declarations; do not extend preset storage. All panel paths below are under `packages/control-panel/`. |
| `ui/shared/models/platform-state.js`: `platformSelectionReducer`'s surface-switch branch, `runPlatformChoice`; `ui/shared/models/platform-choice.js`: `selectPlatform`, `switchRunSettings`; `ui/pages/app.js`: `slotChoice`, `settingsManifestFor`, `currentRunValues`, `appRunPreset`, `publishFromPage`, `startPublicationJob` | Publish switches to a non-Headset Run platform, although the shared Build slot remains Headset. Project the saved Headset platform settings and capture its preset/Custom snapshot rather than serializing Publish's current Run values. |
| `ui/shared/models/run-model.js`: `runEntryFor`, `runSnapshot`, `recordOf`; `src/panel.ts`: `projectRoute`, `publish`, `preparePublish`, `packageRun`, `packageRunInputs`, `effectiveSelection` | Resolve Publish's explicit Headset choice using the same checked owner and preset binding path as Build. Server projection must not trust a caller's arbitrary manifest or mutate stored platform selection. |
| `src/panel.ts`: `publicationApp`, `appControllerMapping`; `src/package-staging.ts`: `stagePackagerInputs`; `src/hand-policy-document.ts`: `handPolicyDocument`; `src/controller-mapping-document.ts`: `stampedControllerMapping`, `controllerMappingDocument`; `src/controller-models.ts`: `stageControllerModels` | Existing actual-publication staging already supports all stamps and realistic-model assets once supplied the effective Headset manifest. Resolve app mapping bindings/revision before staging. |
| `packages/runtime/src/index.ts`: constructor, `applyBakedControllerMapping`; `packages/runtime/src/hand-source.ts`: `headsetInputs`; Headset `packager/src/packager.mjs`: `launcherRoute` | Runtime reads page globals once at startup; launcher uses canonical HTTPS plus the existing XR-entry request. No runtime panel fetch or settings URL override is needed. |
| `ui/pages/app.js`: `packageAction`, `renderDetail` | Place one neutral existing `xrb-help` line in Headset Build, not a new pattern or a freshness warning. |

**Done:** Custom and selected saved Headset presets survive Publish/Update and reload; the actual publisher input page contains the chosen inputs, model mode, hand ray and both resolved controller mappings/revision, with Realistic assets when needed. Invalid/unavailable owner data is refused; missing presets retain Build's checked-current-values fallback and notice. Existing declaration fields, conditional LEFT/RIGHT, chips, rollback and stores remain intact. Build explains re-publishing without adding a third publication state.

**Targeted commands after implementation** (new `headset-publication.test.ts` is planned; the other filenames exist):

```bash
node --test packages/control-panel/test/headset-publication.test.ts packages/control-panel/test/headset-input.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/controller-mapping-document.test.ts packages/control-panel/test/controller-models.test.ts packages/control-panel/test/run-declaration-parity.test.ts
node --test --test-concurrency=1 packages/control-panel/test/headset-publication-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/run-switch-instant-browser.test.ts packages/control-panel/test/run-preset-wiring-browser.test.ts
node --test packages/control-panel/test/run-preset-adapters.test.ts packages/control-panel/test/run-preset-model.test.ts
```

**CI-critical steps:**

```bash
pnpm check:types
pnpm check:names
node --test tools/module-boundaries/scan.test.mjs tools/module-boundaries/entries.test.mjs
node --test packages/control-panel/test/prerequisite-producer.test.ts packages/control-panel/test/prerequisite-delivery.test.ts packages/control-panel/test/prerequisite-foundation.test.ts
node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts
```

Use the pinned root manager/locks; set `XRB_CORE` to this checkout and `XRB_PLUGIN_API="$XRB_CORE/packages/plugin-api/index.ts"`. Browser tests require `XRB_TEST_BROWSER` pointing to an installed browser; skips are not passes. Keep disposable output in the permitted task folder, exposed through an **unused, task-owned short drive alias** if needed, e.g. `XRB_TEST_ROOT=Q:/t` with Q mapped only to that folder; create the test root first and release only the alias created for this task. For public-build fixtures, use the canonical task-owned output path instead: Vite's HTML-proxy resolution does not tolerate the drive alias; those unchanged fixtures pass with canonical `XRB_TEST_ROOT`. No output goes in product embedded sources or user workspaces. Embedded boundary CI uses `pnpm test:embedded --workspace="$XRB_TEST_ROOT/embedded"` (no filter flag); do not run that full lane locally. Core and embedded remain separate workspaces; use published entries, no cross-owner source/test imports or scanner waivers. Keep the native prerequisite-producer pin unchanged; avoid shared CSS/components, and audit exact resource bytes/triples in `src/prerequisite-resources.ts` only if genuinely affected. Public-build fixtures are not headset certification. No full local suite, headset, adb, diagnostic app or ports 5192–5195; any test servers use disposable loopback ports and are stopped before reporting.

## Context

See proposal.md for motivation. Today `preparePublish` reads the current manifest and calls `effectiveSelection(m, 'webxr')`; after Publish's platform switch `isHeadsetBuild(m)` is false. Thus `publicationApp` receives no Headset input stamp and may receive no controller stamp for a host manifest. Build can stamp its own unused local staging, but its APK opens the remote page, not those bytes.

The runtime consumes `__APP_HAND_POLICY__`, `__APP_XR_INPUTS__`, `__APP_CONTROLLER_MAPPING__` and `__APP_CONTROLLER_SCHEMA__` from the published HTML. Input settings are **stamped at Publish time and read at runtime**, not sent in the launch URL. Controller mappings are a separate app choice (`controllerMapping` plus workspace bindings), not fields of a Run preset; resolve the app choice alongside either preset or Custom.

## Goals / Non-Goals

Match Headset Build's effective choice at publication without changing general platform selection or migrating stored data. No Embedded/start-mode work, automatic publication, source freshness detection, Desktop/Browser/Station behavior change, recorder, new URL parameters or launcher replacement.

## Decisions

1. **Carry an explicit Headset publication Run snapshot.** In `publishFromPage`/`startPublicationJob`, after pending settings/platform saves settle and the project is refreshed, use the shared Build slot to project Headset via the existing platform-settings functions. Preserve the existing Headset preset preference key; use the checked declaration's `runSnapshot`/`recordOf` to create the Custom record and compare the selected saved preset through `sameRunValues(preset, run, panelRunRegistry())`. After #200 the explicit registry is required so publication uses the same declaration-owned equivalence as the preset menu; no per-platform comparison is restored. Send the existing `runPreset` ID plus `run` checked-current snapshot for Publish/Update/retry only, not activate/delete/unpublish. Reusing the current Publish platform's `currentRunValues` would repeat the bug.
2. **Resolve once on the server, as Build does.** Extend Publish route/body handling to accept that scoped choice. Project saved Headset platform settings in memory, resolve `packageRun` and apply `withRunPresetValues` using the discovered owner registry before `effectiveSelection` and `appControllerMapping`. Only a discovered Headset build owner can select this path; reject mismatched/invalid records. Capture resolved values and binding bytes before job execution for both legacy and versioned publishers; surface fallback notices. Requests without the new choice keep existing publication behavior. No read-time or publication-time platform/preset-store writes.
3. **Stamp the actual publisher input.** Pass the resolved values to `publicationApp` on both publish branches, retaining existing version stamping. Let `stagePackagerInputs` write the hand/input and mapping blocks and stage Realistic models/licences/notices. Tests inspect the directory supplied to `publisher.publish` or `publisher.releases.publish`, not merely a helper result, receipt or unused package tree. Compare normalized published values to Build's effective resolver on the same captured choice with literal expected values.
4. **Explain the publication boundary, do not detect freshness.** Headset Build gets one always-visible help line: “Input settings and controller mappings take effect after re-publishing; rebuilding the launcher alone does not apply them.” Keep it visible when an existing live publication permits Build; coexist with the existing no-publication guard. This is neutral standing guidance, not a claim that the page is stale. Update README, `docs/controller-mappings.md` and `docs/controller-models.md` where they imply an APK rebuild applies settings.

## Risks / Trade-offs

- Platform/settings saves or a stale preset preference can leak another platform's values → settle writes, project the Headset slot explicitly, validate server-side, cover reload/switch/fallback paths with independent expectations.
- Same mapping ID can hide changed bindings → resolve and stamp binding bytes and revision; test both hands after an edit under the same ID. Do not copy mapping IDs into Run preset storage.
- Local settings can differ from live settings until Publish → the help line states this plainly; retain the two-state live-publication guard, without comparing local source or adding receipts.
- Device behavior is not established by HTML/asset tests → leave only the final real-app acceptance below to the person; preserve #192's known working Online launch path.

## Migration Plan

No settings/schema migration or key cleanup. Deploy the panel change, then publish once to update existing pages. Changing input membership, models, hand ray, selected Run values or either mapping's bindings/revision requires re-publishing. Merely rebuilding an APK does not apply those changes; an installed launcher at the same route needs only a fresh page load after publication, not an APK rebuild solely for input settings. No-op reselecting identical effective values does not require re-publication. Rollback code without deleting stores, signing material or published releases.

## Final person-only device step

After implementation and automated checks, publish **one normal real app** (for example UI Kit) with the chosen Headset inputs/mappings, Build for Headset, install and open it: it must enter XR with those chosen input settings. No diagnostic app or adb investigation is part of this acceptance.
