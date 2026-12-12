# Proposal

**Base precondition:** PR #182 must be on main and the coordinator must announce that implementation may begin. Approval is recorded, but implementation is still on hold; the first implementation shell command is `git fetch origin && git merge --no-edit origin/main` in this task checkout. PR #182 delivers the Run/preset UX and shared platform slots whose behavior this refactor preserves. No other PR is required; the abandoned PR #190 selectable-startup work is not a dependency. Design.md is a complete fresh-agent handoff with the user's goal, decisions, code pointers, inventory, traps and commands; no crew-folder context is needed.

## Why

Run presets are a shared platform contract, but adding a parameter currently requires coordinated edits to fields, modal, chips, comparison and server validation. Move platform knowledge into one declaration so every consumer automatically supports a new declared parameter without changing the visible workflow delivered by PR #182; its state combinations also need fast deterministic tests instead of repeated slow, load-sensitive browser runs.

## What Changes

- Publish an optional version-one Run declaration through the public plugin API: ordered parameter IDs, labels, dropdown/multi-select/switch controls, ordered options, defaults, conditions, preset participation, summary policy, storage bindings, capabilities and feature-owned settings tabs.
- Give built-in Desktop and Browser that same shape; have the Headset packager declare its own parameters through the public API, not a core Headset field factory. Undeclared plugins keep existing target-derived behavior.
- Drive Run fields, the preset modal, client/server preset processing, Custom comparison, reset, chips, defaults and conditional tabs from the same validated declaration and effective values. Remove platform-name branches and parameter/key lists from those generic paths.
- Preserve existing preset and Custom records, browser preference keys, unavailable/hidden selections and read-only loading. Declare Dev server as not in presets or summaries and retain its existing placement.
- Extract pure, DOM-free models for fields/effective values, preset save/load/compare/reset, chips, visibility/tabs and selected-slot/order/queued-save/rollback state. Plain Node tests supply data/events and assert returned state/effects; the renderer and transport become thin adapters.
- Re-express existing browser behavioral assertions as table-driven unit cases. The inspected base has 34 feature-focused browser files: migrate 16 logic-heavy files, shrink two to platform smokes, keep only genuine page checks in 13 and unrelated/page cases in three mixed files; add Desktop and fixture smokes for a planned 20-file browser footprint. The exact inventory and assertion destinations are in design.md.
- Target 50–500 ms pure test-body time (about 0.5–2 seconds including Node runner overhead), measured during implementation rather than claimed now. Keep one fields/preset/platform-switch happy path per platform, a declaration-only fixture wiring smoke and true focus/drag/geometry checks; preserve separate Node storage/HTTP checks.
- Cover pre/post-migration parity per platform and a fixture platform gaining a switch and dropdown by declaration edits alone, including actual server-backed preset save/restore.

## Capabilities

### New Capabilities

None; extend the existing platform and plugin contracts.

### Modified Capabilities

- `platform-targets`: one declaration drives all Run/preset consumers, backward-compatible persistence, conditional feature tabs, generic summaries and deterministic headless Run/preset/queued-save behavior.
- `plugin-api`: optional public versioned Run declaration types and validation, additive package minor version, exact export inventory, documentation and conformance coverage.

## Impact

- Core: `packages/control-panel/ui/platform-declarations.js`, `ui/app.js`, `ui/run-presets.js`, `ui/run-parameter-summary.js`, `src/run-presets-state.ts`, packager discovery and `/api/plugins` serialization, relevant project/run-settings validation, new pure model/state modules and deterministic unit tests; thin browser smoke wiring and its bounded CI step.
- Public boundary: `packages/plugin-api` types, browser-safe declaration validation entry, package minor version and `api-surface.json`; `docs/embedded-extensions.md` and pertinent README guidance.
- Public integration: `embedded/plugins/platform-headset/packager` declaration and tests only; no private station plugin changes, tools, devices or signing changes.
- Dependencies: the plan is approved, but implementation remains on hold until the coordinator announces that PR #182 is on main; then merge main into this branch first. Headset packaging has a fixed Online + Immersive policy owned separately, with no selectable content/startup parameter or backend dependency in this refactor.
- Review size: several hundred changed lines plus parity/conformance tests. Six outcomes keep the new fast-test extraction in the same refactor. Design gives checkpoint done criteria, targeted/CI-critical commands and a split boundary to propose only if a checkpoint proves too large to review; this draft carries only the plan.
