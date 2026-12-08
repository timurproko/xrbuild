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

## Measured results

Added during implementation: the benchmark's cases before and after.

## Order

This is the third of three rebuild speed changes: `rebuild-benchmark` (#154), `rebuild-skip-current` (#155),
`rebuild-changed-part` (#156). Implement and merge them in that order; each later one starts from the merged
earlier one. The visual overview of all three is `overview.html` in the `rebuild-benchmark` change.
