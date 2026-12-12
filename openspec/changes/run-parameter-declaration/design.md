# Design

## Context

See proposal.md for motivation. This is a plan-only follow-up to PR #182, inspected at `055d0058f9df5f793353beba8dab0043ce210466` on `fix/fixes-stream`, not an implementation on that unmerged branch. PR #190 was inspected at `d7aae25c43a458ee09b0256e40c4891607d11ad9` for the shared `headset.startMode` contract. Both were open during planning.

Observed seams in PR #182 (line numbers approximate):

| Current location | Knowledge to move into data |
| --- | --- |
| `ui/platform-declarations.js` | Already holds slot mapping and target-derived debug capabilities; extend rather than create a competing catalog. |
| `ui/app.js:1429–1461, 3934–3958` | Desktop/Browser switches, Run/Headset field factories and conditional Headset controls. |
| `ui/app.js:3090–3150` | Platform kind, preference suffix, current/apply values and reset defaults. |
| `ui/app.js:3163–3188` | Per-platform summary order; monitor/provider label resolution. |
| `ui/app.js:3529–3544` | Hands, Mouse, Debug and controller section applicability. |
| `ui/run-presets.js` | Shape-derived kind, copied key list and comparison exceptions. |
| `src/run-presets-state.ts` | Fixed value schema, Headset key whitelist, target-specific application and overwrite cleanup. |
| `src/packagers.ts`, plugin response | Optional control-panel-only capabilities; public API has no Run declaration. |

`ui/run-parameter-summary.js` already implements the correct boolean tag rule. Keep that behavior, supplying it observations derived from declarations instead of manually assembled platform lists. `packages/plugin-api` is currently package 1.4.0 with `PLUGIN_API_VERSION = 1`; runtime export inventory includes main/testing/browser. Headset is a public embedded packager factory, not a core built-in platform.

The report's 25 platform checks include actual launch/backend decisions as well as UI duplication. Completion means zero platform-name checks, field factories, chip lists or preset key lists in the generic Run/preset/settings-applicability consumers, not deleting legitimate host-versus-web execution backends elsewhere.

## Goals / Non-Goals

**Goals:** One source of parameter semantics, a browser/Node-shared evaluator, compatible existing storage and demonstrable declaration-only extensibility. Effective optimistic settings must be the same input to fields, modal, chips, selected preset and feature tabs.

**Non-Goals:** A new settings design, platform segment/slot changes, a new preset UX, public source promotion, private plugin edits, changing Run support, device launches, signing/toolchain work, or implementing PR #190's packaging/runtime behavior. No dependency installation or workspace writes during declaration discovery. Ports 5192–5195 remain untouched.

## Decisions

### 1. Optional public, data-only version-one declaration

Add `run?: PlatformRunDeclarationV1` to packager metadata and publish its types plus a declaration validator/version constant through the public plugin API. Make the data/evaluator dependency graph browser-safe; the Node root re-exports from its owning module, not vice versa. Use the existing browser entry for browser-safe exports and pin runtime exports in `api-surface.json`; add strict type fixtures because that inventory cannot detect erased TypeScript type changes.

Each declaration contains a stable platform/preset identity, ordered `parameters`, `capabilities` including `debugOverlay`, and ordered `settingsTabs`. A parameter has:

- Stable `id`, `label`, `control` (`dropdown`, `multi-select`, `switch`), ordered `{value,label}` options or a registered option source, and `default` (or a registered default source for app-provided launch defaults).
- `visibleWhen`, `preset: boolean`, and `summary` (`value` by default for choices, enabled-label for switches, or `false`). Optional placement metadata keeps Dev server on the Platform row without a renderer ID check.
- Declarative value/storage bindings and optional effective/disabled rules with explanations. These cover defaults, 3D display forced fullscreen, runtime locks and values that must be retained while unavailable.

Conditions are bounded JSON predicates (`equals`, `includes`, `all`, `any`, `not`) on declared parameter IDs or registered context facts. They are never JavaScript, expressions to evaluate, imports or arbitrary endpoint names. Tabs identify registered feature content (Mouse, Hands, left/right controller mappings, Debug) and use those same predicates. Platform identity, compatibility markers and preference suffixes are declaration data, never inferred inside a renderer or store.

Validate unique IDs, option/default types, references, dependency cycles, safe storage paths and finite size/depth/list limits. Proposed caps: 64 parameters, 200 options per field, 16 tabs, 8 predicate levels and 64 KiB serialized declaration. Refuse an invalid/unsupported declaration with an owner-qualified discovery problem; do not silently substitute another platform. A missing declaration is different and gets the legacy target's default declaration. Retain the existing top-level capabilities compatibility field only at this ingestion boundary; one normalized catalog drives consumers thereafter.

Use a package minor bump (1.5.0 if 1.4.0 is still current, otherwise next minor after merging main); retain `PLUGIN_API_VERSION = 1` for the additive compatible surface. Document the contract, absence behavior and examples in `docs/embedded-extensions.md` and the Headset README.

**Alternative rejected:** callbacks returning fields/chips/validators, or one adapter per named platform. Those merely hide today's duplication and cannot satisfy declaration-only extension.

### 2. One normalized registry and reusable binding primitives

Keep `ui/platform-declarations.js` as the catalog/slot entry point, backed by an isomorphic data/evaluation module shared with server validation. Built-in Desktop and Browser declarations use exactly the public shape; Headset supplies `run` on its public packager factory. Publish only validated JSON in the plugin response. The server and browser resolve the same selected owner/declaration; disabled, conflicting or missing owners cannot silently borrow another owner's schema.

Registered option sources provide displays, monitors and available input methods with existing labels, stale-selection handling and readiness facts. They know about providers/options, not platform names. Static plugin options need no source registration. Generic bindings support scalar paths, option projections (one Display choice carries display plus monitor), and multi-select membership mapped to boolean paths (Headset Hands/Controllers). They address manifest values, existing browser preferences or preset paths as declared, never a custom per-platform read/write function.

New plugin-owned values default to the selected owner's `plugins.<owner>.run` manifest namespace. Explicit reviewed compatibility bindings retain Desktop/Browser legacy paths and Headset's existing `headset` namespace. The loader restricts owner/path claims; prototype keys, unrelated owner namespaces and arbitrary core manifest writes are forbidden. Adding a normal parameter within an admitted namespace requires only its declaration, including binding/default/options.

An effective-value evaluator reads bindings, supplies defaults in memory, resolves availability and forced rules, and evaluates conditions. A shared patch builder writes declared changed values through `settingsWriter`, retaining unrelated and hidden values. It handles option projection, membership, ordered/set comparison, browser preference rollback, and legacy aliases without platform-specific branches. Existing provider/runtime modules still own acquisition and launch behavior.

**Alternative rejected:** three separately maintained client/server schemas or field lists. A shared contract must cover persistence, not just rendering.

### 3. Preserve legacy wire/storage shapes; generalize validation

Keep `config/run/presets.json` version 1 and existing `display`, `monitor`, `inputs`, `fullscreen`, `flat`, Browser `platform: 'browser'`, and nested `headset` records. Their classification and projections become declared compatibility metadata. Keep Desktop's unsuffixed selected-preset preference and Browser/Headset suffixes exactly. Keep browser-local fullscreen/flat Custom storage and app manifest paths unchanged. Do not copy all settings into a new universal payload or rewrite files on GET.

For a newly declaring platform without a legacy format, use additive owner-qualified `runPlatform` and `parameters` fields in the same version-one record. Extend types once; new parameters use declared `parameters.<id>` bindings. Existing built-ins continue writing their old envelope. This permits platform extensibility without expanding a union or whitelist for each parameter.

`src/run-presets-state.ts` receives the resolved registry and runs the same declaration projection/value validation as the client. Persisted provider/monitor choices that are temporarily unavailable remain readable; discovery availability is not a destructive read-time validator. Type/enum validity and request bounds still apply. Unknown-owner records remain preserved and unavailable, rather than invalidating or rewriting every other preset; mutation of their values is refused until their owner/schema is available. Rename/delete/reorder retain opaque records unchanged. Unknown fields are not permission to write undeclared keys: changed/new known-platform values are validated against the declaration, and passthrough data already stored is preserved, bounded and never applied as executable settings.

Keep revision hashes, exclusive locks, atomic replacement, size/count/name limits, conflict errors and target admission. Overwrite clears stale declared data using the declaration's projection, not a Headset/browser deletion list. `withRunPresetValues` applies only a declaration's admitted build bindings: Browser preview choices do not overwrite a build's manifest, while Headset values overlay its existing headset settings. The selected preset still supplies Build/Export values; Custom remains the app's effective choices.

Comparison walks preset-participating declared values, treating multi-select as sets, absent values as declared defaults and forced fullscreen as its effective true value. Hidden stored values retain existing comparison semantics rather than being erased merely because their control disappears. Dev server is declared `preset: false, summary: false`; it never enters modal, snapshot, comparison or reset of preset values.

**Alternative rejected:** rewriting old records into a new schema on read or validating choices only against the currently connected hardware. Both lose existing state or make upgrades unexpectedly destructive.

### 4. Generic rendering, summaries and feature tabs

One renderer iterates visible parameters in declaration order, using the existing shared dropdown, multi-select and switch components. Dropdowns remain half-row columns, two per line; switches occupy a following left-packed line. The preset modal uses the same renderer, filtering only not-in-preset parameters, with all static fields present immediately. Loading dynamic options must not defer the fields themselves or leave a completed save busy. Keep menu anchoring, checkboxes, keyboard support, forced explanations and locks.

One generic snapshot supplies Save/overwrite/duplicate/apply, Custom matching and reset. One summary builder iterates that declaration: hidden or summary-disabled fields contribute nothing; a true switch contributes only its label; a false switch contributes nothing; dropdowns and multi-selects use selected labels and declared empty text. The display option source retains existing monitor/provider label fallback without a platform chip list. Summary uses effective forced values, not stale stored flags.

A shared settings-tab filter evaluates feature declarations against the very same optimistic effective settings, including selected Build preset values. Mouse/Hands and Headset LEFT/RIGHT use identical conditions, not different renderer checks. Debug also requires installed module availability and declared capability. If an active feature tab disappears, select and remember RUN immediately; failed saves roll field values and tab availability back together. Publish keeps no lower card. Existing slot mapping/order, default selection, Build Embedded controls and unsupported Headset Run remain unchanged.

### 5. Headset Start in is the first declaration-only production extension

After migrating existing Headset fields, add Start in to its declaration: `headset.startMode`, options `immersive` / `framed` labelled Immersive / Framed, default Immersive, always visible, in presets, `summary: 'value'`. Order dropdowns as Input, Controller models (when Controllers is selected), Start in, with Hand ray on the switches line. Thus Input + Start in share a row without Controllers; with Controllers, Start in starts the next dropdown row. Controller models keeps Off first.

Reuse PR #190's Headset run-settings type and validation; keep `HeadsetInputs` input-only. Presets use `presets[].headset.startMode`, Custom uses `app.json` → `headset.startMode`, and Build uses `run.headset.startMode`. No new renderer/modal/store/chip case is allowed for this parameter. Missing mode resolves Immersive without modifying disk. Start-mode-free legacy records continue matching default-valued presets. PR #190 alone owns what that mode does to packages/runtime; if not yet integrated, stop short of duplicating its backend and report the dependency.

## Reviewable implementation sequence and size

Prefer one cohesive PR with five small outcome commits/checkpoints, in the same order as tasks.md and the PR body: public contract; registry/bindings/server storage; shared fields/tabs; generic presets/summaries; Start in plus declaration-only conformance. Capture independent baseline expectations before replacing any consumer. The inventory estimates 600–900 production-line changes before added tests; treat it as an order-of-magnitude estimate, not a limit.

If review size proves excessive, request approval to split before changing outcomes: (A) public contract and baseline fixtures without changing consumer behavior, (B) atomic all-platform migration of registry/store/fields/presets/tabs, (C) Start in and end-to-end extensibility acceptance. Each would have its own focused OpenSpec change and plan; do not ship a half-migrated client/server pair or claim item 17 complete at A. Keep B all-platform rather than defer Desktop or introduce a permanent Headset adapter. No split is performed by this plan-only PR.

## Parity and acceptance strategy

Before migration, after PR #182 lands and main is merged here, run focused fixtures against its actual merged code and record explicit expected fields/order/options/defaults/locks/chips/payloads, not expectations computed from the future declaration. Re-run the same assertions after migration. Keep existing focused PR #182 tests; isolate/report known failures rather than accepting them as regression success or weakening assertions. Fix synchronization in any touched flaky fixture deterministically, using request release/response events rather than sleeps.

| Platform | Mandatory before/after cases |
| --- | --- |
| Desktop | Monitor and 3D display, no/single/multiple inputs, unavailable provider, forced fullscreen and tooltip, live 2D locks, Mouse/Hands/Debug ownership, reset, Custom, saved payload and selected-key compatibility. |
| Browser | Monitor-only Display, offered/unavailable Hands with retained hidden Desktop choice, independent preset list, Fullscreen/2D chips and fields, no overlay, Dev server exclusion and no Custom transition. |
| Headset | None/Hands/Controllers/both, Off-first models, conditional ray/model fields and tags, immediate LEFT/RIGHT removal/restore and active-tab fallback, Run disabled, Build uses selected preset/Custom and retains Embedded. |
| Undeclared host/web plugin | Same target-derived defaults/capabilities as before, including station-style host Debug, no source changes or private fixture required. |

At each row assert Run field IDs/labels/values equal modal fields and projected preset keys (except declared development-only fields), chips equal effective selections, and switching platform/reloading leaks no other platform values. Check fixed half-row geometry and switches line, shared platform slots and first-frame selection with existing targeted tests. Start in is the only intentional visible addition and gets separate assertions, not a changed baseline hiding unrelated differences.

Acceptance fixture: a synthetic public packager declares one additional switch and one dropdown by changing only its declaration, using existing generic binding primitives and new IDs not referenced anywhere in core. Through real plugin discovery and server-backed preset endpoints, assert both fields appear in Run and Save preset, save/reload/restore both non-default values, edit either to obtain Custom, reset to defaults, and show correct chips (true switch label only, dropdown selected label). Toggle a declared condition to check hidden fields/tabs. The test must fail if either declaration entry is removed; no renderer, modal, store validator, key list or summary edit accompanies it. The fixture proves plumbing, not execution of an arbitrary new plugin parameter by a device runtime.

Planned focused commands (paths introduced by this change are new tests):

- `node --test packages/plugin-api/test/surface.test.ts packages/plugin-api/test/browser.test.ts packages/plugin-api/test/run-declaration.test.ts`
- `node --test packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/platform-capabilities.test.ts`
- `XRB_TEST_BROWSER="C:/Program Files/Google/Chrome/Application/chrome.exe" node --test packages/control-panel/test/run-declaration-parity-browser.test.ts packages/control-panel/test/run-declaration-extension-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts`
- Focused layout/tab/rollback regressions from PR #182: `run-field-layout-browser`, `package-fullscreen-browser`, `run-switch-instant-browser`, `platform-slot-sync-browser`, and settings-writer tests; run only selected affected files, not the full suite.
- Headset's focused declaration/start-mode tests through its existing isolated public integration fixture; do not run the full embedded lane or an APK/device build.
- `delivery openspec validate run-parameter-declaration --type change --strict --no-interactive` and delivery body preflight.

Browser fixtures use disposable loopback port 0 servers and owned short task-output directories; never an existing panel. Stop all owned processes before reporting. No implementation/runtime test results are claimed by this plan.

## Risks / Trade-offs

- [Generic model accidentally becomes a platform switch under another name] → require declarative bindings and parameter-ID-agnostic fixture acceptance; review removal of listed factories, lists and checks.
- [Client/server schema drift or discovery races] → one validated registry/evaluator, owner-bound resolution for mutations and explicit unavailable-owner handling; no payload-supplied schema.
- [Legacy state loss or preset mismatches] → literal old-format fixtures, byte-identical read checks, absent/default equivalence, retained unavailable selections and existing revision/lock tests.
- [Conditional changes flicker or stale writes undo a newer selection] → reuse optimistic `settingsWriter` overlay/rollback and exercise quick toggles, delayed saves and active-tab fallback.
- [A real PR #182 regression is confused with a reported flaky baseline] → establish a reproducible merged-main baseline first, report blockers precisely, and retain independent expected outputs.
- [New public surface grows too complex] → bounded JSON only, fixed reusable binding primitives and no platform callbacks; reject unsupported future controls instead of guessing.

## Migration Plan

1. Stop after publishing this plan. Await explicit implementation approval and notification that PR #182 is on main, then fetch and merge main into `refactor/run-parameter-declaration` before any implementation. Reconcile finalized platform specs without overwriting their scenarios.
2. Capture per-platform baselines from that merged state; reconcile PR #190 types/backend contract when available. Introduce the optional public API before migrating consumers, with all outcomes still independently reviewable.
3. Switch all Run/preset consumers to the normalized registry, retain legacy data/preference formats and absence behavior, then add Start in and the declaration-only fixture proof. No read-time migration or write on discovery.
4. On implementation failure, revert code commits without transforming user state; preserve original preset/manifest/preferences bytes. New owner-qualified fixture/plugin records may be unavailable to older code; do not promise downgrade compatibility for those new records or delete them silently. Existing built-in records remain in their prior shapes.
