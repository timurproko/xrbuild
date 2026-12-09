## Why

A ready pull request waits 24-29 min for CI. About 92 % of the Node tests job is `packages/control-panel`: 1,950
tests with two workers on one 4-vCPU runner (18-22 min), and its longest file, `update-publication.test.ts`, alone
takes 5-6 min. The same `pnpm test:embedded` suite also runs twice, in Node tests and in Embedded public boundaries
(3.4-4.5 min each). Investigation: task ci-duration, runs 48177426826, 48198834244, 48208109985, 48214610715.

## What Changes

- control-panel's tests run in four parallel jobs, `node --test --test-concurrency=2 --test-shard=<i>/4` with the
  package's own glob, `fail-fast: false`. The other packages run in Node tests without control-panel.
- `pnpm test:embedded` runs only in Embedded public boundaries. Its path filter covers every path that selects Node
  tests, so a pull request that ran the suite before still runs it.
- `update-publication.test.ts` is split into one file per layout; the 66 cases and their bodies are unchanged.
- `CI required` requires every shard: a failed, cancelled or unexpectedly skipped shard job fails it.

Same tests on every pull request, main push, schedule and dispatch; only where they run changes.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `ci-build-gate`: how the Node suite is spread over jobs and what the required aggregate checks.

## Impact

`.github/workflows/ci.yml`, `tools/pr-automation/required.mjs` and its policy test,
`packages/control-panel/test/update-publication*.test.ts` and a shared test helper. The protected check context
`CI required` keeps its name; no ruleset change.
