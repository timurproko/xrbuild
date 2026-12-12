# Proposal

## Why

Run presets are a shared platform contract, but adding a parameter currently requires coordinated edits to fields, modal, chips, comparison and server validation. Move platform knowledge into one declaration so every consumer automatically supports a new declared parameter without changing the visible workflow delivered by PR #182.

## What Changes

- Publish an optional version-one Run declaration through the public plugin API: ordered parameter IDs, labels, dropdown/multi-select/switch controls, ordered options, defaults, conditions, preset participation, summary policy, storage bindings, capabilities and feature-owned settings tabs.
- Give built-in Desktop and Browser that same shape; have the Headset packager declare its own parameters through the public API, not a core Headset field factory. Undeclared plugins keep existing target-derived behavior.
- Drive Run fields, the preset modal, client/server preset processing, Custom comparison, reset, chips, defaults and conditional tabs from the same validated declaration and effective values. Remove platform-name branches and parameter/key lists from those generic paths.
- Preserve existing preset and Custom records, browser preference keys, unavailable/hidden selections and read-only loading. Declare Dev server as not in presets or summaries and retain its existing placement.
- Declare Headset Start in with Immersive/Framed values, default Immersive, and an always-present value chip. Bind to `headset.startMode` and the existing PR #190 contract; do not implement or modify package/runtime startup behavior.
- Cover pre/post-migration parity per platform and a fixture platform gaining a switch and dropdown by declaration edits alone, including actual server-backed preset save/restore.

## Capabilities

### New Capabilities

None; extend the existing platform and plugin contracts.

### Modified Capabilities

- `platform-targets`: one declaration drives all Run/preset consumers, backward-compatible persistence, conditional feature tabs, generic summaries and the Headset Start in field.
- `plugin-api`: optional public versioned Run declaration types and validation, additive package minor version, exact export inventory, documentation and conformance coverage.

## Impact

- Core: `packages/control-panel/ui/platform-declarations.js`, `ui/app.js`, `ui/run-presets.js`, `ui/run-parameter-summary.js`, `src/run-presets-state.ts`, packager discovery and `/api/plugins` serialization, relevant project/run-settings validation and targeted tests.
- Public boundary: `packages/plugin-api` types, browser-safe declaration validation entry, package minor version and `api-surface.json`; `docs/embedded-extensions.md` and pertinent README guidance.
- Public integration: `embedded/plugins/platform-headset/packager` declaration and tests only; no private station plugin changes, tools, devices or signing changes.
- Dependencies: planning only now. Begin implementation only after explicit approval and notification that PR #182 is on main, then merge main into this branch first. Reconcile PR #190's backend contract when available; do not duplicate or change its implementation.
- Review size: several hundred changed lines plus parity/conformance tests. Design describes staged review checkpoints and a separately approved multi-PR fallback; this draft carries only this plan.
