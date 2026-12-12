# Tasks

## 1. Pure tables preserve the inventoried Run assertions

- [x] 1.1 Reconcile the 16 U files and P/M Run logic against current model tests; record exact source case names, assertions, destinations and page/server/deferred dispositions in the PR body, with baseline browser file/case counts and targeted timing.
- [x] 1.2 Extend existing pure suites with independent literal tables for queued presses, switches and failures, overlapping edits, effective/offered inputs, preset save/load/compare/reset and chips; pass `pnpm --filter @xr-build/control-panel test:run-model` and the separate `run-model-boundary.test.ts` guard with browser env unset.

## 2. Browser coverage retains only necessary or deferred integration checks

- [x] 2.1 Coordinate overlapping files with the page-migration owner; remove only precisely mapped cases whose real consumer wiring and corresponding browser smoke pass, split genuine page assertions into retained cases and explicitly list every blocked retirement without editing shipped code.
- [x] 2.2 Pass targeted changed browser and Node integration files, preserving real-page focus/drag/menu/rendering and server payload assertions; publish before/after browser files/cases, unit cases/table rows and measured runtimes including cold/five-warm fast-set timings and any execution blockers.
- [x] 2.3 Pass `pnpm check:types`, `pnpm check:names` and `node --test tools/module-boundaries/entries.test.mjs tools/module-boundaries/scan.test.mjs`; check the final diff is test/script-only apart from these planning artifacts, finish the assertion mapping, record gaps, stop owned processes and publish without a full local suite or waiting for CI.
