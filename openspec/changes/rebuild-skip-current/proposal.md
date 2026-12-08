## Why

A Rebuild repeats work whose inputs did not change. Reconstructed from one real Rebuild of about 69 s: 43 s went to
the host step although no host source had changed (CMake configured again, MSBuild compiled nothing, and an
identical 445 MB runtime was copied and verified again), and 9 s went to downloading all 94 packages into a new
empty store. Each such Rebuild also leaves about 0.8 GB of new files.

## What Changes

- Rebuild compiles the host and the selected native plugins only when the existing freshness check, the one Run
  uses, reports them missing or outdated. Its log names what it skipped and why.
- The app menu gets **Rebuild all**: it prepares every entry from zero, as Rebuild does today.
- A host build whose output equals the published runtime keeps that runtime: no new copy and no second portable
  verification.
- Application component installs share one package store per lock file and install offline when that store is
  complete. The install stays frozen, with scripts disabled and files copied, not linked, into the generation.
- Cache cleanup keeps the store of the current lock file and offers the stores of other lock files for removal.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: what Rebuild skips, what Rebuild all does, and how component installs reuse packages.

## Impact

- `packages/control-panel/src`: `panel.ts`, `preparations.ts`, `host-build.ts`, `host-artifacts.ts`,
  `embedded-inputs.ts`, `cache-maintenance.ts`; `packages/control-panel/ui`: the app menu and the Rebuild dialog.
- Builds on the step durations and the benchmark of `rebuild-benchmark`; its results are recorded in `design.md`.
- Run, Build, Update and the development startup keep their behaviour: they already prepare only what is stale.
