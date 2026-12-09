## Context

`CI required` (`tools/pr-automation/required.mjs`) is the only CI check the `protect-main` ruleset requires (with
`delivery / Delivery check`). It reads `needs` of the jobs it depends on. For a matrix job GitHub reports one result
for all legs: `failure` if any leg failed, `cancelled` if any was cancelled, `skipped` only when the whole job was
skipped by its `if`, `success` only when every leg succeeded.

## Decisions

- **New job `control-panel` (name `Node tests: control-panel <i>/4`), matrix `shard: [1, 2, 3, 4]`,
  `fail-fast: false`.** Same `if`, setup, mesh-supervisor build and env as Node tests. It runs the package's test
  command in `packages/control-panel` with `--test-shard`. A policy test keeps that command equal to the
  package's `test` script plus the shard flag. Node shards by file index (`index % 4`), so the four shards
  together run each file exactly once.
- **Node tests keeps its id and name** and runs `pnpm -r --no-bail --if-present --filter '!@xr-build/control-panel' test`.
- **`required.mjs` adds `control-panel` beside `node`**, with the same selection output: `success` when selected,
  `skipped` otherwise. A missing, failed, cancelled or unexpectedly skipped matrix result fails the aggregate,
  as for every other gate.
- **`test:embedded` leaves Node tests.** The `embedded` selector becomes the `node` selector plus `native/host/`,
  so it is a superset. Embedded installs with `--ignore-scripts` and without `XRB_TEST_MESH_SUPERVISOR`; the
  component test counts in both jobs were identical in all four investigated runs.
- **`update-publication` split:** the case body moves unchanged into `test/helpers/update-publication.ts`, which
  registers one top-level test per layout. Three files call it with `file-edit`, `file-to-directory` and
  `directory-to-file`. Sub-test names stay `<layout>: <point>`.

## Job name references

`CI required` is the only protected context. `Node tests` appears only in a nightly-triage unit test fixture
(sample data). The shared delivery workflow references `CI` as a workflow name, not job names. Docs name only
`CI required` and the public build job.

## Risks

- Shards are split by file count, not duration, so they are uneven; the split of the longest file bounds the
  slowest shard. Four Windows runners instead of one: free for this public repository.
