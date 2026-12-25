# Design

## Start here

**Base:** main `587cc337` (PR 200), after declaration foundation PR 191 and fields/tabs PR 197. Read `openspec/changes/archive/2026-12-12-run-declaration-presets/design.md`, especially Start here and What this PR delivered / what remains; retain the UI/foundation archives' compatibility lessons and `packages/control-panel/test/fixtures/run-model-baseline.ts`. Origin has no `refactor/run-declaration-values` ref at planning time, so there is no parked implementation to adopt.

**One outcome:** Desktop, Browser and Headset page values, applying presets, preference keys and defaults use the checked-owner model, preserving main's behavior and wording exactly.

| Files (under `packages/control-panel/` unless stated) | Seams to change / reuse |
| --- | --- |
| `ui/pages/app.js` | Replace decisions in `currentRunValues`, `applyRunValues`, `runPresetOptions`, `runPlatformKind`, `runPresetKey`, `appRunPreset`, `appRunOption`, `setAppRunOption` and copied defaults/reset branches; keep wrappers only as IO or caller compatibility. Update `chooseRunPreset`, `runSettingsField`, `openRunAdjust`, Build/Export and other value callers. |
| `ui/shared/models/run-page-model.js`, adjacent `.d.ts` | Reuse `pageRunRegistry`, `runView`, field-only fact filtering and owner identity; add pure preference/key resolution or page composition helpers where existing functions lack the page decision. |
| `ui/shared/models/run-preset-model.js`, adjacent `.d.ts` | Reuse `selectedPresetKey`, `selectedRunPreset`, `presetMenuView`, `presetRecord`, `presetValues`, `applyPresetValues`, `resetValues`; no second platform codec. |
| `ui/features/apps/run-presets.js`, `ui/services/settings-writer.js`, `ui/shared/models/platform-adapters.js` | Keep lifecycle/transport and generation-bound save/platform effects. Supply direct owner-bound `context()` to the menu, not shape-based classification of a page snapshot. |
| `test/fixtures/run-model-baseline.ts`, `test/run-model-baseline.test.ts`, proposed `test/run-page-adapters.test.ts` | Literal answers plus execution of actual old/new page seams with supplied IO. File-reading adapter tests stay outside the pure timed set. |
| `test/run-page-model.test.ts`, `test/run-preset-model.test.ts`, `test/run-preset-wiring-browser.test.ts` | Pure decision coverage plus actual page wiring; extend the existing wiring file, do not duplicate or retire it. |
| `docs/development.md` | Describe the completed page-value migration and explicitly retained chip/launch boundaries. |

**Done:** no copied platform classification, fixed parameter lists, preference-key choice or reset/default policy in these page consumers; all requested consumers use owner-bound model results, literal and wiring regressions pass, and the remaining chip scope is explicitly recorded. Thin IO retains main's timing and guards.

## Context and boundaries

See proposal.md for motivation. Main's fields already use `projectRunView`; preset lifecycle already executes pure model effects. Page values/application and keys still have Desktop/Browser/Headset branches, and `runPresetOptions` retains unused `compatible`/`defaults` callbacks. Replace these, not the working transport or queues.

No summary-chip migration or removal of `runValueChips`/obsolete chip arrays; keep their inputs compatible. No declaration-only extensibility suite, four-smoke CI lane, new public API or field, dependency, recorder, Headset packaging/publishing or private integration edits. Backend launch guards (unsupported Headset Run, runtime preset locking, pending-save refusal) remain explicit. Existing storage routes, revisions, atomicity and formats remain unchanged.

PR 202 separately edits `ui/pages/app.js` and Publish. Keep hunks local; when it lands, merge main to reconcile that overlap, inspect the merge and rerun affected focused tests. Do not copy its publication work or broaden this PR.

## Decisions

### Literal baseline first, then each consumer

After approval, handwrite main's current/apply/key/default expectations and make tests execute main's actual functions before changing production. Commit and push that passing baseline first, with commands/results recorded. Expected answers must not come from the new model or declaration. Cover all three platforms, preference precedence and legacy copying, selected-key suffixes, hidden Hands, absent/default/forced-fullscreen equality, resets with run defaults, error text and choice/save failure timing. Then replace snapshots, application, keys/selection and defaults in small pushed steps, keeping the single outcome open until all are delivered. A model-only parity test or copied imitation of old code is not baseline evidence.

### One owner-bound view, distinct field and value facts

Resolve from `panelRunRegistry`/served `platformRunOwners`; never reconstruct an owner or infer it from a platform name. Observe `surface` explicitly from the page for Run/Build/Publish. Use the view's snapshot and `presetRecord` for existing record-shaped callers; use `presetMenuView`/`selectedRunPreset` for list separation and Custom. `presetValues` refuses the wrong selected owner before any preference/manifest write. `applyPresetValues` supplies manifest/preference patches bound to the registry entry's owner, preserving hidden unoffered Hands. Remove unused menu callbacks instead of leaving a second policy source.

Keep `displayUnavailable` field-only: the disabled-provider switch shows saved false, while snapshots/chips/Custom still count external display fullscreen. Preserve missing-preference manifest Fullscreen fallback, explicit false, set equality, Headset ignored host constants, old aliases, Dev server exclusion and exact labels/refusal wording. Render model-produced labels rather than dropping them at the page boundary. Defaults are evaluated in memory; retain only main's existing legacy preference-copy writes on read.

### Pure preference decisions, IO-only page effects

Have pure helpers return ordered current/legacy key lookup and compatibility-copy decisions from supplied identity and stored data; app code only reads/writes localStorage. Preserve app-level keys shared by Desktop/Browser, unsuffixed Desktop selected-preset key and exact Browser/Headset suffixes, current-before-legacy and per-app-before-per-platform aliases. Reuse declared preference names/default resolution and preset-key metadata; do not make a parallel platform lookup table.

Keep existing choose-before-apply timing, synchronous preference writes, SettingsWriter enqueue/overlay, render, await and reload order. Reuse generation-bound platform effects for queued presses/rebases; do not invent a queue. Tests cover a queued press retaining rollback ownership, stale replies and failed application without shifting responsibility into the renderer. Check explicitly that no local variable shadows an imported adapter name.

## Targeted verification

Planning runs only pinned OpenSpec/body validation, name guard and diff checks; no implementation acceptance is claimed. After approval, execute only the applicable focused sets below, not the full local suite:

| Area | Command / evidence |
| --- | --- |
| Baseline first | `node --test packages/control-panel/test/run-model-baseline.test.ts packages/control-panel/test/run-page-adapters.test.ts` against the old page, push before switching consumers; rerun unchanged expectations after. Adapter filename is proposed. |
| Pure fast set | `pnpm --filter @xr-build/control-panel test:run-model`; keep seven-file set IO-free and report actual counts. |
| Models/adapters | `node --test packages/control-panel/test/run-page-model.test.ts packages/control-panel/test/run-preset-model.test.ts packages/control-panel/test/run-preset-adapters.test.ts packages/control-panel/test/run-model-boundary.test.ts packages/control-panel/test/platform-adapters.test.ts packages/control-panel/test/platform-state.test.ts` plus new page adapter test. |
| Storage/package/writer | `node --test packages/control-panel/test/run-presets-state.test.ts packages/control-panel/test/headset-run-presets.test.ts packages/control-panel/test/run-declarations.test.ts packages/control-panel/test/package-run-parity.test.ts packages/control-panel/test/settings-writer.test.ts packages/control-panel/test/settings-writer-rollback.test.ts` |
| Actual page | With explicit installed `XRB_TEST_BROWSER`, `node --test --test-concurrency=1 packages/control-panel/test/run-preset-wiring-browser.test.ts packages/control-panel/test/browser-run-presets-browser.test.ts packages/control-panel/test/headset-run-presets-browser.test.ts packages/control-panel/test/preset-save-browser.test.ts packages/control-panel/test/run-declaration-context-browser.test.ts`; add owner/list/apply/reset/Custom, surface/label and failure/queued rollback regressions, wait for real operation completion, not optimistic DOM alone. No skips as passes. |
| Types/names/boundaries/pin | `pnpm check:types`; `pnpm check:names`; `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs packages/control-panel/test/prerequisite-producer.test.ts`. No scanner exceptions or producer-pin refresh. |
| Public-build fixtures | `node --test --test-concurrency=1 packages/control-panel/test/public-build.fixture.ts`, with owned `XRB_TEST_ROOT` and `XRB_BUILD_GATE_REPORTS` per `docs/ci-build-gates.md`; fixture payloads are not native/device evidence. |
| Node tests job | Preserve `.github/workflows/ci.yml` Node tests, all four control-panel shards and embedded/public-build lanes unchanged; affected suites run locally above, full integration remains CI. |
| Publication | `delivery openspec validate run-declaration-values --type change --strict --no-interactive`; `delivery check-body --body-file .artifacts/pr-body.md` (final mode at completion); `git diff --check`. |

Use the assigned crew task folder for disposable output and proof, with an owned short alias if Windows spawned-tool path depth requires it. Tests bind disposable loopback ports (prefer 0); never start dev panels on 5192–5195. Stop every owned browser/server before reporting. Record results and known gaps; do not wait for CI or mark ready/merge.

## Risks / Trade-offs and migration

- [Pure tests pass but page wires the wrong owner/fact/label] → literal old-page proof, thin adapter traces and actual browser checks, including a declared plugin owner's application namespace (not the deferred extensibility suite).
- [Queued failure rolls back the wrong press or surface] → keep existing generation/receipt ownership and add held-request failure/rebase traces plus page regression.
- [Parallel app.js edits] → local hunks and explicit PR-202 reconciliation described above.
- [Partial chip migration creates scope drift] → leave chip implementation/arrays intact and preserve record-shaped inputs until the next PR.

No data migration. Deploy compatible code only; rollback reverts code, never presets, preferences or user manifests.

## Delivered / remaining

- Baseline-first commit `b46e0c5b` ran 18 literal tests against the unchanged page before any production edits, then was pushed. The adapter suite extracts actual page seams; expectations are handwritten, not model-derived. `e25e1d44` migrates the consumers; `8d8c9732` adds page regressions.
- `currentRunValues` projects the owner-bound effective snapshot; `applyRunValues` resolves the selected owner's record before applying model patches. Preference helpers own exact keys/alias-copy decisions; selected-preset keys, filtering, comparison and reset defaults are model-owned. No new transport, writer or platform queue.
- The final focused Node command in the handoff ran 188 tests with no failures/skips; the unchanged seven-file pure fast set ran 205 tests (434.5 ms Node-reported duration). Types/names passed; module-boundary and prerequisite-producer-pin checks passed 6 tests without pin refresh or exceptions.
- All five targeted browser files in the table passed: 10 tests, no skips. New wiring tests cover a queued failed press after a surface switch, list separation, plugin-owner application/reset/Custom, Build surface facts and model-label rendering. Tests wait for saved server state as well as optimistic DOM.
- Public-build fixtures passed 17 tests on the direct task output path. An initial run through a short drive alias failed in Vite's inline HTML proxy resolution; using the direct path passed without source or gate changes. Fixture payloads do not establish native/device acceptance.
- PR 202 was still open at final inspection, so no publication work or speculative base merge was absorbed. Node/shard/embedded/public-build CI lanes remain unchanged. No full local suite or dev panels were started.
- Summary migration and obsolete arrays, declaration-only extensibility, Headset packaging/publishing and recorder remain excluded. The legacy chip renderer is retained unchanged; owner-qualified parameter records bypass it until the separate summary slice, avoiding an incompatible-record crash. This is not a claim that plugin summary chips have migrated.
