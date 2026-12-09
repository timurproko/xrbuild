## Context

`embeddedInputs(core)` returns one fingerprint over: every file of `embedded/` outside build output; the source
trees of `packages/runtime`, `sdk`, `ui-kit`, `app-icon` and `react`; and 19 single files, 12 of them sources of
the control panel itself (`project-build.ts`, `plugin-manager.ts`, …). Its consumers:

| Consumer | File | Uses the fingerprint for |
| --- | --- | --- |
| Application components | `service-artifacts.ts` | `needsBuild`, the Rebuild needed notice, the Publish/Build lock |
| Component rebuild | `embedded-workspace.ts` | a new generation: copy, install, build every package |
| Embedded app web build | `project-build.ts` | whether `build/projects/<key>` is current |
| Embedded app working copy | `embedded-project-state.ts` | whether installed sources changed |

`embeddedWorkspacePlan` already computes the workspace packages, their directories and their workspace
dependencies (seven packages today: the managed runtime, three apps, three plugin packages), in build order.

The service runtime (`embeddedServiceRuntime().root`) is read through `serviceModuleFile` and
`pluginServiceContext` only: plugin module files and the `node_modules` they resolve. No consumer reads an app's
build output from it; apps are built by `rebuildBundledProject` into `build/projects/<key>`.

## Goals / Non-Goals

**Goals:** a change invalidates only what is built from it; no stale output; one code path with a switch back.

**Non-Goals:** reusing the built output of an unchanged package inside a new generation (considered below);
loading changed plugin code without a restart; changing native freshness.

## Decisions

### D1. A shared fingerprint and one per package

`embeddedInputs` additionally returns `shared` and `units`:

- **shared**: every filtered `embedded/` file that lies in no package directory (root `package.json`, lock file,
  workspace file, docs), the dependency pins, the root manifests, and the recipe version of D4.
- **units[name]**: the package's own filtered files, then `shared`, then the unit fingerprints of its workspace
  dependencies in sorted order. The managed runtime's unit covers `packages/runtime`; the core package sources an
  embedded package can import (`sdk`, `ui-kit`, `react`, `app-icon`) stay in `shared` because imports of them are
  not declared per package.

A file is assigned to the deepest package directory that contains it. A file that fits nowhere is shared, so an
unknown input can only invalidate more. The existing whole fingerprint stays available and is, as before, what a
snapshot is checked against while it is copied.

### D2. Application components follow plugin packages only

`sourceFingerprint` in `service-artifacts.ts` becomes the hash of `shared` and the units of the packages under
`plugins/`, each with its dependencies. `runEmbeddedWorkspace(…, 'build')` for the service runtime builds only
those packages; `build:embedded` and `test:embedded` keep building and testing everything. The snapshot still
copies the whole workspace, because a frozen install needs every importer of the lock file.

Effect: editing an embedded app leaves `needsBuild` false: no notice, no lock, no Rebuild, no restart. Editing a
plugin rebuilds components, without building any app.

A test asserts that nothing under `projects/` in the service runtime is opened while every plugin service loads
and a package is built, so the premise stays checked.

### D3. An app's build and working copy follow its own unit

`inputs()` in `project-build.ts` and the comparisons in `embedded-project-state.ts` use `units[<app package>]`.
The unit includes the app's workspace dependencies, so Launcher goes stale when UI Kit or the runtime changes, and
`embeddedPrerequisites` keeps building those first. An app without a package (static `dist/` only) uses `shared`
plus its own files.

### D4. A recipe version replaces the panel source hashes

`COMPONENT_RECIPE = 1` in `embedded-inputs.ts` enters `shared` instead of the 12 panel source files. A guard test
hashes those files and compares with a recorded value: when one changes, the test fails until the author either
raises the number (output could differ) or updates the recorded hash (it cannot). `app-runtime.ts` and the package
manifests stay real inputs.

### D5. One switch, development panel first

`XRB_REBUILD_SCOPE=whole` makes every unit and the component fingerprint equal the whole fingerprint, which is
today's behaviour through the same code. The default is `units` in the development panel and `whole` in user
mode. A later one-line change makes `units` the default everywhere, after the split has run in development.

### D6. Equivalence test

For each benchmark case (plugin file changed, app file changed, dependency of an app changed, shared file
changed) a test prepares the workspace twice, by this change's path and from zero with `whole`, and compares the
content inventories of the plugin directories in the service runtime and of each app's output. It runs in the
public Node CI lane.

### Considered: copy the built output of unchanged packages into a new generation

After D2 the component rebuild builds one package (`hand-tracking-input`) and no app, and an app build builds the
app and its one or two dependencies. Copying previous output would save a few seconds at the price of a second
source of truth for output. It is decided on the benchmark's numbers after this change, as a separate change.

## Risks / Trade-offs

- A unit misses an input and an old build is used → unknown files are shared; the D6 test; Rebuild all; `whole`.
- A plugin starts reading an app's built files from the service runtime → the D2 test fails.
- The recipe number is forgotten → the D4 guard test fails in CI.
- A bundler output is not reproducible, making D6 flaky → the test then compares file lists and sizes for that
  package and states it.
- One extra rebuild after upgrading, because old receipts hold the whole fingerprint → stated in the job log.

## Implementation notes

Decisions taken during implementation, in the spirit of D1–D6:

- **Development panel means `XRB_DEV_SNAPSHOT`.** The development launcher sets it for the isolated development panel;
  `rebuildScope()` returns `units` there and `whole` otherwise. An `XRB_REBUILD_SCOPE` of `units` or `whole` (case and
  spaces ignored) overrides both; any other value counts as unset.
- **What belongs to the managed runtime.** The runtime's unit holds `packages/runtime/src`, `packages/runtime/package.json`
  and `app-runtime.ts` (which copies it into `.app-runtime`), so a runtime change makes every app that depends on it
  stale but not the plugin packages, which do not. The other core package sources and manifests stay shared (D1).
- **Plugin folders without a `package.json` are shared.** Following D1 and the spec strictly, a plugin file outside any
  workspace package (for example a service module of `plugins/debug`, or a `plugin.json`) belongs to no package and
  invalidates every app as well. Narrowing this (a plugin-only part that apps do not follow) is left to a later change.
- **A working copy compares only the files its app follows.** A working copy holds the whole embedded workspace and its
  source baseline lists every file, so comparing the baseline alone would still make it outdated on any change. In
  `units` scope the comparison takes only the files of the app's package, of the packages it depends on and of no
  package (`packageFollows`); in `whole` scope, every file, as before. A refresh still merges the whole tree.
- **The whole fingerprint still guards copies and finished builds.** A snapshot is checked against it while it is
  copied, and the input rechecks after a component build, an app build and a working-copy refresh compare it too, so an
  unrelated edit during a build still fails that build, as before; only what counts as stale afterwards follows units.
  `operation.json` and component generation markers keep the whole fingerprint; a working copy's `.xrb-working.json`
  records its app's fingerprint, because its state check compares the two.
- **Static apps.** An app without a build or dev script never needed a valid package workspace. In `units` scope its
  check reads the plan when it can; without one every input counts as shared for it. In `whole` scope no plan is read.
- **The upgrade note.** When a receipt holds the current whole fingerprint but the part's own fingerprint differs, the
  job log says `… was prepared by an earlier version, with one fingerprint for every embedded input: this happens once
  after the upgrade.`: for application components (Rebuild), an app's cached build (Build) and a working copy refreshed
  by the working-copy update job. A working copy refreshed inside Run or Build has no job line for it.
- **D2's test reads, not lists.** The readiness check fingerprints the whole service runtime by listing and stating it,
  which is an integrity check, not a use. The test records every file read in the panel process (module loads and
  the fs functions that read content) while every plugin service loads, and requires none under `projects/`. Package
  builds run in child processes; that a units component rebuild leaves no app output in the runtime, and the plugin
  services still load, shows nothing needs it.
- **The guard hash.** `test/embedded-recipe.test.ts` records the recipe files as they are with this change on the merged
  main (#152–#155), with recipe 1. Its hash ignores checkout line endings.
- **D6 runs in the public Node lane.** `test/rebuild-equivalence.test.ts` matches the `test/**/*.test.ts` glob that the
  Node tests job runs (`pnpm -r --no-bail --if-present test`). It prepares one fixture core incrementally in `units`
  scope through the four cases and, for each, a new workspace from zero in `whole` scope, and compares the plugin
  folders of the service runtime (without `node_modules`) and every app's output by content. The fixture's package
  builds are deterministic, so no case needed the list-and-size fallback.
- **The benchmark names its scope.** `rebuild-bench.ts` prints the rebuild scope; it runs `whole` unless
  `XRB_REBUILD_SCOPE=units` is set, as the user panel does.

## Measured results

`XRB_REBUILD_SCOPE=units XRB_BENCH_ROOT=<empty folder> node packages/control-panel/test/fixtures/rebuild-bench.ts`, all
five cases, three runs per case, medians in seconds; same machine and settings as the earlier rebuild changes (Intel
Core Ultra 9 275HX, Windows 11 10.0.26300, Visual Studio 2022 Build Tools, Node v24.21.0, Microsoft Defender real-time
protection off). Before is `rebuild-skip-current`'s after (#155, measured at `c83a4f6e`; case 2 after its review fix
at `572a9609`); the benchmark itself did not change since, apart from printing the scope, so it was not measured
again. After is this change at `d5ced961` in `units` scope (the development panel's default). In `whole` scope the
code computes the one fingerprint of before (held by `rebuild-scope.test.ts`), so its numbers are the before column.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| **checks** | 0.0 → 0.0 | 2.7 → 2.6 | 2.1 → 2.5 | 2.0 → 2.5 | 1.5 → 1.6 |
| **application components** | 25.3 → 16.7 | — | 22.8 → 14.5 | 22.5 → **skipped** | — |
| component install | 8.7 → 8.9 | — | 6.5 → 7.0 | 6.4 → — | — |
| component builds | 4 packages → 1 (1.4) | — | 4 packages → 1 (1.4) | 4 packages → — | — |
| **host and plugins** | 191.2 → 193.3 | skipped | skipped | skipped | 45.9 → 46.0 |
| **total** | 216.2 → 210.5 | 2.7 → 2.6 | 24.8 → **16.9** | 24.6 → **2.5** | 47.3 → 47.5 |

Runs of one case varied by at most 3.1 s (case 5 run 1, the first compile after the edit). What the numbers say:

- An app file change no longer touches application components: Rebuild runs only its checks (2.5 s), shows no Rebuild
  needed notice and locks nothing. The changed app is built when it is next run or built, by its own cached build
  (`build/projects/<key>`), which builds the app and its one or two dependencies, as before this change.
- A plugin file change rebuilds components with one package build (`@xr-build/hand-tracking-input`, 1.4 s) instead of
  four (about 10 s in the #154 baseline): the three apps are no longer built into the service runtime. Copy, install
  (7.0 s, pnpm linking every importer of the lock file) and the output check remain; that is what the considered
  "copy the built output of unchanged packages" would address, and with one package build left it would save little.
- The first build saves the same three app builds. Cases 2 and 5 do not involve application components and are
  unchanged within the runs' spread; checks of cases 3 and 4 include the contribution check added by #155's review fix,
  which #155's after numbers for those cases predate (about 0.5 s).
- Case 1 and the host step are unchanged otherwise.

## Order

This is the third of three rebuild speed changes: `rebuild-benchmark` (#154), `rebuild-skip-current` (#155),
`rebuild-changed-part` (#156). Implement and merge them in that order; each later one starts from the merged
earlier one. The visual overview of all three is `overview.html` in the `rebuild-benchmark` change.
