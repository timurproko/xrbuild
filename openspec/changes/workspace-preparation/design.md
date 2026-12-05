## Context

Readiness is spread across the panel. `preparationNeeded` checks services and, since the neutral-names change,
workspace packages; `prepareRebuild` keeps flags per kind; Run and Build preflights check host and native plugins
separately; package prerequisites and plugin dependencies are checked only when a package resolves, so they fail
late. Receipts (host, native plugins, services, embedded working copies, project outputs, prepared runtimes, run
settings, caches) each compare absolute `core` and `source` paths. The development snapshot
(`dev-workspace.ts`) rebinds native receipts and prepared runtimes and rebases saved paths and package metadata after
copying.

## Goals / Non-Goals

**Goals:**

- One place that answers "is this workspace ready, and what must Rebuild do", used by every caller.
- Receipts that stay valid after a copy when their inputs match, and are reported stale when they do not.
- A development snapshot that behaves like a normal workspace without knowing about any kind.

**Non-Goals:**

- Changing what each kind builds or how (CMake, pnpm, runtime installers stay as they are).
- Sharing build output between workspaces through a global cache.
- Changing packaging, the leak gate or the prerequisite review rules.

## Decisions

1. **Preparation entries.** A `Preparation` has `id`, `label`, `check(scope) -> { ready } | { needed, reason }` and
   `prepare(scope, job)`. Entries declare their order (packages before services before native before runtimes,
   dependencies and prerequisites). `scope` carries core, workspace, user root and the selected plugins. Rebuild
   runs every needed entry in order; Run and Build run the entries they need and refuse with the first reason;
   the Rebuild needed notice lists the reasons. Restart after an entry is a result flag, not caller logic.
   Alternative considered: keep per-kind code and add a shared "needs rebuild" aggregator. Rejected: callers would
   still decide what to prepare, which is where the drift comes from.
2. **Receipt format.** `{ version: 2, kind, owner: <root id>, paths: relative, inputs: sha256, status }`, where the
   root id is `core`, `workspace` or `user`, resolved by the reader. Each kind supplies its input set. Readers accept
   version 1 receipts unchanged until a kind writes version 2. Alternative considered: keep absolute paths and teach
   the snapshot to rewrite them. Rejected: it is the current approach.
3. **Plugin dependencies as an entry.** The dependency check and preparation from `plugin-dependency-preparation`
   become one entry, so Rebuild and the readiness notice report and prepare them too, not only Build.
4. **Snapshot.** Copy sources, settings and existing output (excluding Git and caches, as today), then nothing else.
   The first panel start reads readiness from the list; mismatched inputs show as Rebuild needed.

## Risks / Trade-offs

- [The first dev launch after an SDK, lockfile or toolchain change rebuilds what changed] → This is the behaviour of
  a normal workspace and replaces failures or stale copies.
- [Migrating many receipt kinds at once] → Version 1 receipts stay readable; kinds move one at a time behind the same
  reader.

## Migration Plan

Three pull requests under this change, each releasable on its own: the preparation list (callers move onto it), the
receipt format (kinds move one at a time, version 1 still read), and the snapshot simplification (rewrites deleted
once every kind reads version 2). Rollback is reverting the pull request; version 1 receipts remain valid.

## Prerequisites

- Start after #130 (`neutral-runtime-names`) merges: it adds the workspace-package check and install to Rebuild
  (`workspacePackagesStale`, `rebuildDeps.installWorkspace`), the incompatible-native-build handling in the snapshot
  and `lockImporters`, all of which become entries or are removed here.
- `plugin-dependency-preparation` (#132) should merge first; its dependency check becomes the dependency entry.
- Deliver as three pull requests, one per Implementation outcome, all linked to this change (rename or split the
  change per pull request if the workflow needs exactly one change per pull request).

## Code map (start here)

Readiness and Rebuild today, in `packages/control-panel/src/panel.ts` (search by name):

- `preparationNeeded(native)`: what `GET host` reports as `componentsNeedRebuild` (services, workspace packages,
  optionally native).
- `prepareRebuild(ctx, native, force)`: the per-kind flags (`installPackages`, `prepareServices`, `buildNative`,
  `servicesPending`) and the restart decision; called from `startJob` for the kinds in `prepares`.
- `nativeRebuildNeeded()`, `workspacePackagesStale()`, `embeddedServiceReadiness(...)` (`service-artifacts.ts`),
  `resolvedHostFreshness(...)` (`host-build.ts`): the current checks that become entry `check`s.
- `rebuildDeps` (`setupServices`, `rebuildNative`, `installWorkspace`): the current prepare steps and the test seam;
  keep an equivalent seam on the registry so `test/rebuild-components.test.ts` style tests still stub steps.
- Package job preflights: `packageBuild(...)` calls `prepareDeliveryRuntimes(...)` (`delivery-runtime-setup.ts`).

Receipts that compare absolute paths (the version 1 formats to read and replace):

- Native plugins: `plugin-artifacts.ts` (`nativeArtifacts`, `writeNativeReceipt`, `coreNativeCompatibility`).
- Host: `host-artifacts.ts`. Services: `service-artifacts.ts`. Embedded working copies: `embedded-project-state.ts`,
  `cache-maintenance.ts`. Project outputs: `project-build.ts`, `embedded-project-output.ts`.
- Prepared runtimes: `hand-mesh-runtime.ts` (`meshRuntimeReceipt`, `resolveMeshRuntime`). Run settings scope:
  `project-run-settings.ts`. Package graph stamp: `packageGraphReady` / `writePackageGraphStamp` in `panel.ts`.

Snapshot rewrites to delete (outcome 3), in `dev-workspace.ts`: `rebaseSavedPaths`, `rebasePackageMetadata`,
`reboundReceipt` / `mirrorPreparedRuntimes`, and the native receipt rebinding loop in `prepareDevSnapshot`.

Tests to extend: `test/rebuild-components.test.ts`, `test/package-graph.test.ts`, `test/dev-workspace.test.ts`,
`test/plugin-payload.test.ts`, `test/service-artifacts.test.ts`. Manual check: run the development panel
(`docs/development.md`) on a fresh snapshot and confirm it reports the same readiness as the source panel.

Name rule: no plugin or vendor name in core code, tests or docs (`docs/confidentiality.md`).

## Open Questions

- Whether a plugin's declared preparation for a large dependency runs inside Rebuild or as its own install dialog.
