## Context

This change turns the proposal in `XR Build: architecture analysis and proposed rebuild plan` (a consolidation of
the earlier architecture analysis and rebuild investigation) into work that can be picked up in a fresh session.
The document's claims were checked against `main` at `7067bac`. This section records what holds, what has moved
and what was not checked.

### Claims checked against the code

| Claim in the document | Result on `main` |
| --- | --- |
| `panel.ts` has 2,757 lines | Now 3,044 lines; `server.ts` 1,117. The module is still growing. |
| The panel static server returns a changed stylesheet on the next request; no hot reload | Holds. `serveStatic` (`http.ts`) sends `cache-control: no-store`; `server.ts` has no watcher. `EventHub` (server-sent events) already reaches every open page. |
| A developer mode exists to hang a dev-only watcher on | Holds. `createServer({ developerMode })` in `server.ts` already gates the Design menu entry and `/design`. |
| The app dev server and the core runtime mirror exist | Holds. `runtime-mirror.ts` (`mirrorRuntime`, `liveRuntimeFor`), started in `host-runner.ts`, specified by "Embedded dev runs follow core runtime edits". |
| App and service inputs are too broad | Holds. `embeddedInputs` (`embedded-inputs.ts`) hashes the whole `embedded/` tree (minus build output folders) plus `packages/{runtime,sdk,ui-kit,app-icon,react}/src` and about twenty named core files. `sourceFingerprint` in `service-artifacts.ts` uses exactly that value, so any edit under `embedded/projects/**` sets `needsBuild`. `runEmbeddedWorkspace(..., 'build')` then installs and builds the whole workspace plan. |
| An unchanged app's working copy is refreshed after an unrelated app edit | Consistent with the code (`embedded-project-state.ts` reads the same whole-tree inputs); not re-run here. |
| The host fingerprint changes on a timestamp-only change | **Not accurate for the cached host.** `hostSourceFingerprint` (`host-artifacts.ts`) hashes paths and file bytes; the receipt path in `resolvedHostFreshness` compares that value. Timestamps decide in two other places: every plugin (`outdated: source.ms > builtMs` in `resolvedHostFreshness`) and the host when no receipt exists (`hostFreshnessAt`, packaged or legacy layout). |
| Header Rebuild forces host and plugin build commands | Holds. `startJob` calls `prepareRebuild(ctx, native, force = kind === 'host-rebuild')`; with `force`, `rebuildNative` runs `rebuildHost` with no options, which runs `rebuildCoreHost` (CMake configure and build, runtime copy, portable verification) and every plugin. |
| One stale plugin sends automatic preparation down the broad native path | Holds. `HostFreshness.outdated` is true when any plugin is outdated; `nativeRebuildNeeded` reads it; `prepareRebuild` then calls `rebuildHost` without `pluginsOnly`, so the host is rebuilt too. Only Update (`update-rebuild.ts`) chooses `pluginsOnly` when the host is current. |
| Plugin builds are per plugin | Partly. `rebuildNativePlugins` loops over every project of the selected origin; there is no per-plugin selection. A plugin receipt (`plugin-artifacts.ts`) records core, source and status only, no inputs and no output integrity. |

Not established by the document or by this check: the cause and duration of the wait that started the
investigation, defect rates, and real compile times. No native build was run for this plan.

### Architecture reading

The boundaries the document lists exist: host, plugin C ABI, standalone runtime, SDK, UI kit, panel, and the
resolve, stage, verify, target pipeline. The panel's `src/` is about 20,600 lines in over a hundred modules; the
freshness logic itself lives in small files (`host-artifacts.ts` 149, `plugin-artifacts.ts` 111,
`service-artifacts.ts` 105). The coordination in `panel.ts` is the part that keeps per-kind flags. This change does
not rewrite the panel: it changes what each check reads and how finely preparation is dispatched.

## Open pull requests

| Pull request | What it owns | What this change must do |
| --- | --- | --- |
| #130 `neutral-runtime-names` (ready, finalized) | Renames `xrb-host.exe` to `app-host.exe` and core plugin DLLs to `app_*.dll` with an `xrb_*` fallback; bumps the portable policy and producer pin; edits `host-artifacts.ts`, `host-build.ts`, `update-rebuild.ts`, `panel.ts`, `dev-workspace.ts`; adds the workspace-package check and install to Rebuild. | Start outcomes 2 and 3 after it merges. Never hard-code a binary name or DLL pattern; reuse the constants and patterns in `host-build.ts`. Keep its one-time host rebuild (policy bump). Outcome 1 does not touch its files except `panel.ts`/`server.ts` in unrelated places. |
| #131 `workspace-preparation` (draft plan) | One ordered preparation list used by the Rebuild needed notice, Rebuild, Run and Build; one receipt format (`version: 2`, root-relative paths, `inputs` hash, version 1 still read); a development snapshot with no kind-specific code. Its spec says Rebuild prepares every entry that is not ready, and "each kind supplies its input set". Non-goal there: changing what each kind builds. | Do not add a receipt format, a second registry, or readiness flags in `panel.ts`. Outcomes 2 and 3 register finer entries (services, each app, host, each plugin, each declared contribution) and supply narrower input sets through #131's contract. Do not edit `dev-workspace.ts` rewrites; #131 deletes them. Input sets must be location-independent (relative paths, normalized line endings as `coreNativeCompatibility` does) so #131's copied-workspace scenario keeps holding. |
| #132 `plugin-dependency-preparation` (draft plan) | Build checks declared plugin dependencies against their pins before resolving and prepares them through the plugin's `delivery-dependency-setup` export; new file `delivery-dependency-setup.ts`; `build-pipeline` spec. | No overlap in files. Outcome 3 uses a plugin's `deps.lock.json` content as pinned-dependency identity in that plugin's input set and never prepares, fetches or checks dependency files itself. |

Overlap to settle with the maintainer before outcome 3 starts: once #131 lands, a warm header Rebuild no longer
forces native work, and plugin readiness becomes an input hash instead of a timestamp. Those two results of the
source document are then delivered by #131. Outcome 3 here is what remains: separate host, per-plugin and
per-contribution decisions, toolchain identity in the inputs, output integrity for plugins, and dispatch that
builds only the units that are not ready.

Order: outcome 1 can start now. Outcomes 2 and 3 need #130 merged and #131's first two outcomes merged. If #131
is withdrawn or delayed, stop and ask; do not build a parallel mechanism.

## Goals / Non-Goals

**Goals:**

- A panel stylesheet edit is visible in the open development panel without a page reload.
- An edit inside one app does not make services or other apps stale.
- A change to one native unit builds that unit and its actual consumers, and nothing else.
- Every reuse is proven: matching inputs and verified output. Anything unknown counts as not ready.

**Non-Goals:**

- A new build system, a shared or remote cache, native hot swapping, a panel-wide rewrite.
- Changing the default Run mode, the plugin C ABI, private workspace scripts, release, signing, package
  verification, published output, or CI commands.
- A receipt format, preparation registry or snapshot behaviour (owned by #131), dependency preparation (owned by
  #132), binary names (owned by #130).
- Splitting `panel.ts` by domain. The document recommends doing that as related work touches it; new logic in this
  change goes into the existing small modules or new ones, not into `panel.ts`.

## Decisions

1. **Reload transport.** Reuse `EventHub`: a new `assets-changed` event with the changed paths relative to the UI
   folder. The watcher is `fs.watch(uiDir, { recursive: true })` with the same debounce pattern as
   `runtime-mirror.ts`, created only when `developerMode === true`. Alternative: a dev server such as Vite for the
   panel UI. Rejected: the panel UI is plain modules served as files; a bundler would change every launch.
2. **What the browser does.** For `.css`: load the new stylesheet with a cache-busting query, swap the `<link>`
   when it has loaded, keep the old one on error. For `.html`, `.js` and anything else: show a non-blocking
   "Panel files changed" notice with Refresh. Refresh automatically only when no job is active, no dialog is open
   and no form field differs from its saved value; otherwise keep the notice. One shared client module, included by
   every panel page.
3. **App input set.** An app's inputs are: its own folder (source inventory, existing omit rules), the workspace
   packages it depends on transitively (from `package.json` dependencies resolved inside the embedded workspace,
   as `embeddedWorkspacePlan` already orders packages and `embeddedPrerequisites` already walks them), the vendored
   runtime, its build script, the lockfile, and the build settings its recipe consumes. Other apps are not inputs.
   When the dependency walk cannot resolve a reference, fall back to today's whole-tree fingerprint for that app
   and say so in the job output.
4. **Service input set.** Services are plugin packages under `embedded/plugins/**` and the packages they depend
   on. `embedded/projects/**` is an input only for a project package that a service actually imports. The service
   build runs the recipes of those packages and their prerequisites, not the whole workspace plan.
5. **Themes and icons.** Not assumed runtime-only. A file is launch-only only when the recipe reads it at launch
   and no build output embeds it; this is declared per case in the input-set code with a test, never inferred.
6. **Native units.** Units are the host, each plugin (grouped by plugin key, as `rebuildNativePlugins` already
   groups projects) and each declared optional native contribution (`rebuildPluginContributions`). Each unit's
   inputs: source bytes and membership (relative paths, `\r\n` normalized), CMake generator and compiler identity
   from the validated desktop tools, build configuration, the plugin SDK headers and core pins
   (`coreNativeCompatibility`), the unit's own `deps.lock.json`, and for the host the portable policy.
7. **Native output integrity.** A plugin receipt records an output fingerprint, checked on read as the host
   receipt already does. Missing, changed, failed, cancelled or foreign state is never ready.
8. **Dispatch.** `rebuildHost` gains a selection of units; the callers pass the units that are not ready. The
   forced path stays: the explicit host build command (`rebuild-host.ts`) and `rebuildHost` without a selection
   build everything. A contribution with undeclared inputs is always built when its plugin is selected, and the job
   output says why.
9. **Consumers.** A plugin SDK header change makes the host and every plugin stale; a host-only source change
   makes only the host stale; a plugin source change makes only that plugin stale. This follows from the input
   sets and needs no dependency graph beyond them.

## Risks / Trade-offs

- [A missed input lets the host load an outdated hardware plugin] → Input sets include everything the current
  checks read; unknown or undeclared inputs fall back to building; tests cover each consumer rule in decision 9;
  the forced command stays. This outcome needs careful review before merge.
- [A narrower service input set skips a needed rebuild] → The fallback in decision 3 applies to services too; the
  existing output check (`installedFingerprint`) stays.
- [A browser refresh loses work] → Automatic refresh only in the idle state of decision 2; otherwise a notice.
- [Hashing sources on every readiness poll is slower than reading timestamps] → Keep an in-memory cache keyed by
  size and timestamp per file, as a shortcut only: a cache hit skips hashing, a miss rehashes. The stored decision
  is always the content hash.
- [The first check after upgrading rebuilds units whose record cannot prove its inputs] → One-time and announced in
  the job output.

## Migration Plan

One pull request, three outcomes in order; each is safe to stop after. Outcome 1 can merge alone if outcomes 2 and
3 wait on #131: in that case split this change so that the reload outcome ships as its own change and pull request
(the workflow allows one change per pull request), and keep the remaining two here. Rollback is reverting the
commit of an outcome; records written by a later outcome are ignored by earlier code and cause one rebuild.

## Verification the implementer reports

Not Implementation outcomes; evidence to collect and report per outcome, in isolated state
(`tools/dev-panel/dev-panel.mjs`, `docs/development.md`):

- Command counts before and after for: no edit, a panel stylesheet edit, an app style edit, a UI kit edit, a
  timestamp-only native change, one plugin source change, a host-only change, an SDK header change.
- A deliberate miss for each reuse (changed input, corrupted output, failed and cancelled build).
- Run, Build, Rebuild and Update exercised where the outcome affects them; Update's partial-failure behaviour
  unchanged (`update.ts`, `update-rebuild.ts`).
- The existing Windows native journey with desktop output and no hardware for outcome 3.

## Code map (start here)

Outcome 1, reload:

- `packages/control-panel/src/server.ts`: `createServer`, `developerMode`, `uiDir`, the `serveStatic(res, uiDir,
  ...)` routes. `packages/control-panel/src/http.ts`: `EventHub`, `serveStatic`.
- `packages/control-panel/ui/`: `app.js` and the page scripts; find where each page opens its event stream.
- Pattern to copy for watching and debounce: `packages/control-panel/src/runtime-mirror.ts`.
- Tests: `test/server.test.ts`, `test/navigation-server.test.ts`, the browser tests named `*-browser.test.ts`.

Outcome 2, app and service reuse:

- `embedded-inputs.ts`: `embeddedInputs`, `buildInventory`. `embedded-workspace.ts`: `embeddedWorkspacePlan`,
  `embeddedPrerequisites`, `runEmbeddedWorkspace`. `service-artifacts.ts`: `sourceFingerprint`,
  `embeddedServiceReadiness`, `setupEmbeddedServices`. `embedded-project-state.ts`: `installedSourcesChanged`,
  `refreshEmbeddedProject`. `embedded-project-output.ts`: `effectiveInputFingerprint`.
- Tests: `test/service-artifacts.test.ts`, `test/embedded-workspace.test.ts`, `test/embedded-projects.test.ts`,
  `test/embedded-project-workflows.test.ts`, `test/rebuild-components.test.ts`.

Outcome 3, native:

- `host-build.ts`: `resolvedHostFreshness`, `nativePluginPlan`, `rebuildNativePlugins`, `rebuildCoreHost`,
  `rebuildHost`, `RebuildOptions`. `host-artifacts.ts`: `hostSourceFingerprint`, receipts. `plugin-artifacts.ts`:
  `nativeArtifacts`, `writeNativeReceipt`, `coreNativeCompatibility`. `update-rebuild.ts`: `rebuildForUpdate`.
  `panel.ts`: `nativeRebuildNeeded`, `prepareRebuild`, `rebuildDeps` (after #131 these are registry entries).
- Tests: `test/host-build.test.ts`, `test/native-origins.test.ts`, `test/rebuild-components.test.ts`,
  `test/native-build.fixture.ts`. These intercept build commands; no compiler runs in them.

Rules that apply throughout: no vendor, product or plugin name in core code, tests or docs
(`docs/confidentiality.md`); discovery stays read-only; nothing writes into product sources.

## Open Questions

- Whether outcome 2 or outcome 3 goes first after the reload: app reuse helps app iteration sooner, native
  selection helps desktop preparation sooner. The plan lists reuse first, as the source document recommends.
- Whether the reload outcome should ship as its own pull request now instead of waiting in this one for #131.
- Whether, after #131, outcome 3's remaining scope is still wanted in full or only the per-plugin split.
