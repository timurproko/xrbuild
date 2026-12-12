# Design

## Context

See proposal.md for motivation. Source of truth is the 34-file inventory and migration audit in `../archive/2026-12-12-run-parameter-declaration/design.md`, including commit `b200111b`. Archived task 3.6 reads:

> Record the Run browser migration audit in design.md (every U/P/M inventory assertion mapped to a Node destination, marked page-only or listed as a gap) and add the missing pure cases it found; moving the browser cases themselves is follow-up work (see design "What PR 191 delivered / what remains").

The inventory classifies 16 U, 2 S, 13 P and 3 M files. Seven suites already form `test:run-model`; existing tables cover 30 rollback traces, rapid Hand ray edits and cross-field merges. Reuse these before adding duplicates. Page consumers remain separately owned by `refactor/run-declaration-ui`.

## Goals / Non-Goals

Preserve every assertion while moving exhaustive logic to immutable, explicit-event unit tables. No shipped code, dependencies, page redesign, new Run fields, packaging policy or CI edits. Browser smokes owned by the page migration are not duplicated here.

## Decisions

- Reconcile all 16 U suites and logic in P/M against named tests in run-model, run-preset-model, run-declaration-parity, platform-state and settings-save-state. Expand literal-baseline tables for queued presses × surface switch × failure, overlapping edits, effective/offered inputs, presets and chips. Never generate expectations with the model under test.
- Keep an exact case-name mapping table in the PR body: source file/case, replaced assertions, destination file/case/table rows, retained page assertions and deferral reason. Split mixed cases rather than deleting focus, drag, menu placement or rendering coverage. Preserve server-only payload/storage assertions in ordinary Node integration suites, outside the IO-guarded fast set.
- Do not retire a browser case merely because a model passes: require the actual consumer to use that model and the corresponding wiring smoke to pass. Otherwise retain it and list it as deferred. In particular retain unmodeled running locks, save-error Run refusal, versionFrom request wiring and legacy field-error decisions until their owning change supplies proof. Stale Headset checkbox intent needs a named equivalent, not a silently dropped case.
- Keep all 2 S and page-only P assertions; the archived 20-file target depends on parallel page work and is not an unconditional target of this test-only change. Coordinate overlapping browser edits instead of merging unrelated production changes.
- Measure the same explicitly listed browser subset before/after with installed-browser env and task-owned output, plus the fast set with browser env unset (one cold/five warm, report median). Report files, runner cases and table rows separately; skips are not executed proof. If browser execution is blocked, report the blocker rather than a made-up timing. Never start panels on ports 5192–5195.

## Risks / Trade-offs

- Assertion loss → exact old-to-new case table, explicit page/server destinations and deferred rows.
- Model/page divergence → consumer-wiring retirement gate; no production fix hidden in tests.
- Parallel test conflicts → coordinate file ownership and retain blocked cases rather than changing app.js.
- Timing noise → comparable commands, recorded counts and warm median, no brittle stopwatch assertion.

## Migration Plan

After approval, deliver the unit/assertion mapping first, then retire only proven duplicates. Run targeted modified suites and `run-model-boundary.test.ts`, `pnpm check:types`, `pnpm check:names`, and `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs`. No full local suite. Push through the normal delivery publication path; report immediately without waiting for CI. Revert test changes to roll back; there are no user-data changes. Stop every owned disposable process before handoff.
