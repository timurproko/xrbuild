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
