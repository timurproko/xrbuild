# Proposal

**Base:** PR #182 is on main; this change builds on its Run/preset UX and shared platform slots without changing them.

## Why

Run presets are a shared platform contract, but adding a parameter currently requires coordinated edits to fields, modal, chips, comparison and server validation. Move platform knowledge into one declaration so every consumer automatically supports a new declared parameter without changing the visible workflow delivered by PR #182; its state combinations also need fast deterministic tests instead of repeated slow, load-sensitive browser runs.

## What Changes

Scope (an approved split): this change delivers the additive foundation only. Page consumers in `ui/pages/app.js` are not migrated, so the visible workflow from PR #182 cannot change. The page-code migration, the generic preset lifecycle and chips, and the declaration-only extensibility test follow in a separate change; design.md "What PR 191 delivered / what remains" hands them over.

- Publish an optional version-one Run declaration through the public plugin API. It carries:
  - ordered parameter IDs and labels;
  - dropdown, multi-select and switch controls, with ordered options;
  - defaults, conditions (visibility, disabled, forced, tooltips) and live editing;
  - preset participation and summary policy;
  - storage bindings, capabilities and feature-owned settings tabs.
- Give built-in Desktop and Browser that same shape. The Headset packager declares its own parameters through the public API. Undeclared plugins keep their existing target-derived behavior and capabilities.
- Build one owner-bound registry from the checked declarations. Server-side Run preset validation, classification, Build and Export use it, along with the declared bindings. Existing preset records, Custom values and browser preference keys keep loading with main's exact admission and messages, and reads write nothing.
- Add pure, DOM-free models, each with a `.d.ts`:
  - `run-model.js`: fields, effective values, chips, tabs and display options;
  - `run-preset-model.js`: snapshot, save, load, apply, compare, reset and menu decisions;
  - `platform-state.js`: selected slot, surface and pins, queued platform saves and the order queue;
  - `settings-save-state.js`: merge, acknowledgement and rollback. `settings-writer.js` becomes a thin adapter over it.

  Plain Node table tests replay independent baselines taken from main. The timed `test:run-model` set reads no files and starts no server.
- Record the migration audit of the 34-file Run browser inventory. It maps each state assertion to a Node destination or marks it page-only, and lists the gaps the follow-up must close.

## Capabilities

### New Capabilities

None; extend the existing platform and plugin contracts.

### Modified Capabilities

- `platform-targets`: one declaration drives all Run/preset consumers, backward-compatible persistence, conditional feature tabs, generic summaries and deterministic headless Run/preset/queued-save behavior.
- `plugin-api`: optional public versioned Run declaration types and validation, additive package minor version, exact export inventory, documentation and conformance coverage.

## Impact

- Core:
  - `ui/shared/models/platform-declarations.js`, the new `ui/shared/models/run-declaration.js`, `ui/shared/models/run-model.js`, `ui/shared/models/run-preset-model.js`, `ui/shared/models/platform-state.js` and `ui/shared/models/settings-save-state.js`;
  - `ui/services/settings-writer.js` (now a thin adapter);
  - `src/run-declarations.ts`, `src/run-presets-state.ts`, `src/packagers.ts` and `/api/plugins` serialization in `src/panel.ts`;
  - the fast `test:run-model` script and its unit suites.

  `ui/pages/app.js` is unchanged.
- Public boundary:
  - `packages/plugin-api` types, the browser-safe validation entry, minor version 1.5.0 and `api-surface.json`;
  - `docs/embedded-extensions.md` and `docs/development.md`.
- Public integration: the `embedded/plugins/platform-headset/packager` declaration and its tests only. There are no private station plugin, tool, device or signing changes, and no selectable Headset content or startup parameter.
- Follow-up: the parked branch `refactor/run-declaration-ui` and the remaining tasks verbatim are in design.md. Review size stays within one foundation PR.
