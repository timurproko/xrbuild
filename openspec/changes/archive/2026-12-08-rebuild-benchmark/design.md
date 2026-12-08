## Context

Rebuild runs the panel's preparation list (`panel.ts`, `preparations.ts`) with `force`: workspace packages,
application components (`setupEmbeddedServices` → `runEmbeddedWorkspace`), then the host and selected plugins
(`rebuildHost`). The only timing evidence today is file timestamps left behind by a Rebuild.

### Reconstructed baseline (one Rebuild, development workspace, 2026-12-08)

| Part | Time | Evidence |
| --- | ---: | --- |
| Copy 267 source files into a new generation | 2 s | generation folder created → `store/` created |
| `pnpm install` into a new empty store (94 packages, 186 MB) | 9 s | `store/` created → `node_modules/.modules.yaml` |
| Build scripts of the packages that have one | 10 s | newest file in each `dist/` |
| Fingerprint the 183 MB result twice, write receipts | 5 s | `.xrb-working.json` → `.xrb-service-runtime.json` |
| Reload plugin services, find the toolchain, scan the host build tree | 9 s | receipt → first CMake file written |
| CMake configure and MSBuild with nothing to compile | 5 s | CMake files → `host-prerequisites.json` |
| Copy the 445 MB host runtime and verify it for machine paths | 25 s | new `r-*` folder → host receipt |
| Configure and build the native plugins | 4 s | host receipt → last plugin receipt |

These are one sample at one-second resolution, without the checks before the first write and without the restart.
One pass of `embeddedWorkspacePlan` plus `embeddedInputs` was timed at 1.1 s on the main checkout.

## Goals / Non-Goals

**Goals:** durations in the job log of every Rebuild; a repeatable benchmark with the five cases; baseline numbers.

**Non-Goals:** making anything faster; changing what Rebuild prepares; a timing display outside the job log.

## Decisions

### D1. Durations are job lines, written by the preparation list and the two recipes

`PreparationList.prepare` measures each entry and writes `<label>: <seconds> s`. `runEmbeddedWorkspace` and
`rebuildCoreHost` write the same line for their parts: plan and fingerprints, copy, install, each package build,
output verification, configure and compile, runtime publication, portable verification. The Rebuild job ends with
`Rebuild took <total> s: <label> <seconds> s, …`. A monotonic clock is used; a cancelled or failed step writes the
time until it stopped. The Rebuild dialog shows job lines already, so no UI change is needed.

Alternative considered: a structured timing object in the job result. Not chosen: the log is what a person copies
into a report, and tests can read lines.

### D2. The benchmark copies the core inputs so it may edit them

`test/fixtures/rebuild-bench.ts` takes `XRB_BENCH_ROOT=<new empty folder>`. It copies `embedded/`, the package
sources named by `embeddedInputs`, `native/` and the dependency pins into `<root>/core`, uses `<root>/workspace`
as the workspace and calls the same functions as Rebuild with a `JobContext` that collects the D1 lines. Cases:

1. first build (empty workspace);
2. nothing changed;
3. one line appended to a publisher module;
4. one line appended to a source file of the launcher app;
5. one comment appended to a host source file.

It prints one table of step times per case and deletes its folder. Cases that compile need the fetched core
dependencies and a native toolchain; without them the benchmark runs the component cases and says what it skipped.
It never writes to the checkout it was started from. It is not part of `pnpm test`.

### D3. Results live in this file

The benchmark's baseline table is added below under **Measured baseline** during implementation, with the machine,
Node version and whether real-time virus scanning was on. The follow-up changes add their own results to their
own design files.

## Risks / Trade-offs

- Timing lines change job logs that tests match → tests match by pattern, and the lines keep one fixed format.
- The copied core differs from a real checkout (no `.git`, no installed panel dependencies) → the benchmark imports
  the panel code from the real checkout and only passes the copy as `core`.
- A network install makes case 1 vary → each case is run three times and the median is reported.

## Implementation notes

Decisions taken during implementation, in the spirit of D1–D3:

- **Labels are fixed.** Top-level Rebuild steps use the preparation entry labels (`workspace packages`,
  `application components`, `host and plugins`) plus `checks` (the preparation checks before the first write). Parts:
  `component inputs`, `component plan`, `component copy`, `component install`, `component build <package>`,
  `component input recheck`, `component output check`, `plugin services reload`, `toolchain`, `host checks`,
  `host configure`, `host compile`, `host runtime publication`, `host portable verification`, `host`,
  `native plugins`, `plugin contributions`. The format lives in `src/step-timing.ts` and reads back with
  `parseDurationLine`.
- **Other jobs that prepare entries** (Run, Build, preview) go through the same `PreparationList.prepare`, so they
  also write the duration line of an entry they prepare. The `checks` line and the `Rebuild took …` summary are
  written only by the Rebuild job; the summary is written also when the job fails or is cancelled, before the
  `FAILED`/`CANCELLED` line.
- **The benchmark copies the native libraries instead of linking them.** Rebuild refuses links under `third_party/`
  (the input-hands contribution and the native dependency check both reject them), so the fetched libraries (about
  0.6 GB, found in the checkout's `third_party/` or a fetched generation under the user workspace) are copied once
  into the core copy, outside the timed runs. Only files Git would carry are copied from the checkout.
- **The benchmark measures the recipe, not the panel.** It runs the Rebuild checks, application components when they
  need building and `rebuildHostInWorker` (the panel's native builder), as the panel does under `force`. Panel-only
  parts are not measured: workspace packages (the benchmark workspace has none), `plugin services reload` and the
  panel restart. A run that changes nothing in the components therefore skips them, as Rebuild does.
- **Producer pin re-reviewed.** `host-build.ts` is an input of the reviewed prerequisite producer pin
  (`REVIEWED_PREREQUISITE_PRODUCER` in `prerequisite-producer.ts`), so wrapping its steps in duration lines moved the
  computed identity. The pin was re-reviewed and moved with a note, as every host-build change does: no recipe change,
  and the producer fingerprint function itself is unchanged.
- **Before/after check.** The benchmark compares `git status` of the checkout and a stamp (names, sizes, times) of the
  native library folder before and after, and fails when either changed.

## Measured baseline

`XRB_BENCH_ROOT=<empty folder> node packages/control-panel/test/fixtures/rebuild-bench.ts` at `cd24a549`, three runs
per case, medians in seconds. Machine: Intel Core Ultra 9 275HX (24 logical cores), 63 GB RAM, Windows 11
(10.0.26300), Visual Studio 2022 Build Tools; Node v24.21.0; Microsoft Defender real-time protection off.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| **checks** | 0.0 | 1.5 | 1.4 | 1.4 | 1.4 |
| **application components** | 24.7 | — | 24.3 | 24.0 | — |
| component inputs + plan | 2.1 | — | 2.0 | 2.0 | — |
| component copy | 1.4 | — | 1.3 | 1.3 | — |
| component install | 8.6 | — | 8.7 | 8.4 | — |
| component builds (4 packages) | 10.4 | — | 10.2 | 10.1 | — |
| component input recheck + output check | 2.2 | — | 2.2 | 2.2 | — |
| **host and plugins** | 193.9 | 42.5 | 42.5 | 43.1 | 43.8 |
| host configure | 4.3 | 1.2 | 1.2 | 1.2 | 1.2 |
| host compile | 144.9 | 4.2 | 4.1 | 4.0 | 6.2 |
| host runtime publication | 1.9 | 1.9 | 1.9 | 1.8 | 1.8 |
| host portable verification | 31.9 | 31.5 | 31.6 | 32.5 | 30.7 |
| native plugins | 6.6 | 1.5 | 1.5 | 1.4 | 1.4 |
| plugin contributions | 0.4 | 0.4 | 0.4 | 0.4 | 0.4 |
| **total** | 218.6 | 44.0 | 68.3 | 68.3 | 45.2 |

Runs of one case varied by about 5 s at most (case 1: 214.9–220.0 s). What the numbers say for the follow-up changes: with
nothing changed, a Rebuild still spends about 42 s on the host, three quarters of it in portable verification of
the copied runtime; a changed plugin or app file adds about 24 s of components, a third of it the package install
into a new store. The 26 s and 43 s of the reconstructed sample above agree with cases 3 and 4.
