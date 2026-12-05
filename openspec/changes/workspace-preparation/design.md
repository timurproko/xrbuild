## Context

Readiness was spread across the panel. `preparationNeeded` checked services and workspace packages; `prepareRebuild`
kept flags per kind; Run and Build preflights checked host and native plugins separately; package prerequisites,
prepared runtimes and plugin dependencies were checked only when a package resolved, so they failed late.

## Goals / Non-Goals

**Goals:**

- One place that answers "is this workspace ready for this action, and what must it prepare", used by every caller.
- Actions refuse early, with the entry's reason, when they need an entry they cannot prepare themselves.

**Non-Goals:**

- Changing what each kind builds or how (CMake, pnpm, runtime installers stay as they are).
- Receipt formats and the development snapshot (see Follow-up changes).
- Changing packaging, the leak gate or the prerequisite review rules.

## Decisions

1. **Preparation entries.** A `Preparation` has `id`, `label`, `check(request) -> { ready } | { needed, reason }`,
   `preparedBy(request)`, `exclusive` and `prepare(request, job)`. The request names the action (`notice`, `rebuild`,
   `run`, `browser`, `package`), whether it is native, whether Rebuild forces it, and for Build what its resolved
   package needs. Entries are ordered: workspace packages, services, native host and plugins, prepared runtimes,
   then plugin dependencies. An entry the action does not use answers ready.
   Alternative considered: keep per-kind code and add a shared "needs rebuild" aggregator. Rejected: callers would
   still decide what to prepare, which is where the drift comes from.
2. **Callers.** The notice lists the labels of every entry not ready for `notice`. Rebuild prepares every entry not
   ready, in order. Run, browser actions and Build start their prepare-then-act job when an entry is pending, and
   refuse before starting it with the first pending entry they may not prepare (`preparedBy` false). Exclusive
   entries keep the existing rule that apps and other jobs must be stopped. A restart is a result of an entry, not
   caller logic. Steps keep the `rebuildDeps` seam so tests still stub them.
3. **Entry behaviour carried over unchanged.** Workspace packages are installed only by Rebuild (a failed packager
   import stays cached until a restart), so Build refuses while they are stale; Run and previews do not use them.
   Rebuild always compiles the host and selected plugins, as the explicit host rebuild always did. Plugin code left
   pending since start counts for the notice and Rebuild; Run and Build keep refusing it themselves. Prepared
   runtimes are a Build-only entry because only a resolved package knows which runtimes it needs; a runtime no plugin
   can prepare stays blocked in resolution as before.
4. **Plugin dependencies as an entry.** The dependency check and preparation from `plugin-dependency-preparation`
   become one entry after prepared runtimes. Like runtimes it is a Build-only entry: only a resolved package knows
   which dependencies its used payloads project, so Build checks and prepares it in its job; a dependency without a
   plugin preparation still stops the Build naming the plugin's documented step.

## Risks / Trade-offs

- [Build now refuses while workspace packages are stale] → It previously started a job whose packager might not
  load; the refusal names Rebuild, which installs them.
- [Every action evaluates the list's checks] → Checks are the same ones callers already ran; entries an action does
  not use answer ready without work.

## Prerequisites

- `neutral-runtime-names` (#130) is merged: its workspace-package check and install became an entry.
- `plugin-dependency-preparation` (#132) is merged; its dependency check became the dependency entry (task 1.2).

## Follow-up changes

Planned when this change was proposed, split out to keep one outcome per pull request. They need the owner's
decisions below before they start, and each gets its own OpenSpec change and pull request.

### Location-independent receipts (proposed change `workspace-receipts`)

Outcome: receipts record root-relative paths and an input hash, so a copied workspace is ready when its inputs match.

- One shared receipt format `{ version: 2, kind, owner: <root id>, paths: relative, inputs: sha256, status }`, root id
  `core`, `workspace` or `user`, resolved by the reader. Each kind supplies its input set (sources, SDK headers,
  lockfiles, toolchain). Readers accept version 1 receipts until a kind writes version 2.
- Requirement to add: a receipt records paths relative to its owning root and a hash of its inputs; it is valid when
  its inputs match, wherever its workspace is, and stale when any input differs. Scenarios: a copied workspace with
  unchanged sources, SDK headers, lockfiles and toolchain is ready without rebuild or rewrite; a changed plugin SDK
  header makes every native plugin built with the earlier header need Rebuild.
- Receipts with absolute paths today: native plugins (`plugin-artifacts.ts`: `nativeArtifacts`, `writeNativeReceipt`,
  `coreNativeCompatibility`), host (`host-artifacts.ts`), services (`service-artifacts.ts`), embedded working copies
  (`embedded-project-state.ts`, `cache-maintenance.ts`), project outputs (`project-build.ts`,
  `embedded-project-output.ts`), prepared runtimes (`hand-mesh-runtime.ts`), run settings scope
  (`project-run-settings.ts`) and the package graph stamp (`panel.ts`).
- **Decision needed: state folder keys.** The folders that hold these receipts are named from hashes of absolute
  paths: native `w-`/`b-` from the plugin source (and core), host `h-`, services `e-` and embedded project state from
  the core, workspace and projects paths. Root-relative fields inside a receipt do not let a copied workspace find
  its state; the keys must change (re-key with a legacy-key fallback, or move receipts next to their output), and a
  re-key migration is needed for about eight kinds.

### Snapshot without kind-specific code (proposed change `workspace-snapshot`)

Outcome: development snapshots copy sources, settings and output only, and get readiness from the same list.

- Copy sources, settings and existing output (excluding Git and caches), then nothing else; the first panel start
  reads readiness from the preparation list, and mismatched inputs show as Rebuild needed. Delete, in
  `dev-workspace.ts`, `rebaseSavedPaths`, `rebasePackageMetadata`, `reboundReceipt` / `mirrorPreparedRuntimes` and the
  native receipt rebinding loop in `prepareDevSnapshot`, once every kind reads version 2 receipts.
- Requirement to add: preparing a development snapshot copies sources, settings and existing output only, with no
  step specific to any kind of prepared state, and its readiness comes from the same preparation list. Scenario: a
  fresh snapshot reports the same readiness as its workspace, and one Rebuild makes it ready for Run and Build.
- **Decision needed: `node_modules` in snapshots.** pnpm writes absolute `virtualStoreDir`/`storeDir` into
  `.modules.yaml`; no receipt format changes that, so `rebasePackageMetadata` cannot simply go. Either the snapshot
  stops copying `node_modules` (one Rebuild installs into the snapshot), or the workspace-packages entry treats a
  foreign virtual store as stale.
- **Decision needed: saved settings.** `rebaseSavedPaths` rewrites absolute paths in `xrb-plugins.json`,
  `xrb-panel.json`, `config/` and `projects/`. These are settings, not receipts: their writers must store relative
  paths first.
- The snapshot skips `build/` and `.xrb/`, where most receipts live, so "copy existing output" also changes what the
  snapshot copies; it depends on the folder-key decision above.

## Open Questions

- Whether a plugin's declared preparation for a large dependency runs inside Rebuild or as its own install dialog.
