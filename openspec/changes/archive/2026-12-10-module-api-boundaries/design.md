## Context

Inventory taken on 2026-12-10 at core `634d5c19`.

**Plugins → core.** Workspace plugins (separate private repository) reach core only through `XRB_CORE` or a `core`
argument joined to a hard-coded path. They load about thirty core files: control-panel `src` modules (mesh runtime,
mesh contract, mesh run, mesh setup, mesh package, python environment, extension catalog, native dependencies, host
build, build pipeline, delivery scan/gates/prerequisites/runtime, package content, plugin payload, PE imports,
plugin manager, vendor path reviews, host package config, hosted artifact, target access, projects, publishers,
plugin config), `packages/app-icon/src/icon.ts`, deprecated `packages/sdk/src/*` shims of runtime files, runtime
`hands.ts`, and test/UI files (`control-panel/test/pe.fixture.ts`, `vendor-build.fixture.ts`,
`sdk/test/recording.ts` with its data, `control-panel/ui/shared/job-lines.js`). One packager reads `XRB_CORE` at module
load and gets no context, because core passes context only to `createPackager` exports. Two plugins keep separate
copies of the same core-loading helper. Nine CMake defaults use `$ENV{XRB_CORE}/...`; `XRB_HOST_DIR` is unused.
Core already passes `XRB_PLUGIN_SDK`, `XRB_THIRD_PARTY`, `XRB_CORE_THIRD_PARTY` and `XRB_PLUGIN_BIN_DIR` to the
plugin builds it runs (`resolvedPluginCmakeVars`); a plugin's own build script assembles them itself.

How core calls plugin scripts: `delivery-runtime-setup` and `delivery-dependency-setup` `prepare({...core,
workspace, sourceRoot, dependencyRoot, userRoot, ...})`; mesh setup `plan`, `status`, `refresh({core, ...})`,
`install({core, python, ...})`; packagers via `createPackager(context)` or the legacy `packager` object. All
in-process; the panel sets `process.env.XRB_CORE ??= repo` (a stale shell value wins).

**Embedded plugins → core** (`embedded/` is a separate pnpm workspace whose plugins ship to user workspaces): hand
input build scripts load `host-build`, `plugin-artifacts`, `embedded-inputs`, `native-dependencies`; the headset
packager loads `app-icon`; the debug plugin reads `control-panel/ui/design-system/enhancers/dom-controls.js`; one CMake default uses
`XRB_CORE`.

**Inside core.** Every cross-package source import is relative; declared workspace dependencies are unused.
- control-panel → runtime: 49 imports of 20 runtime files, about 15 of them not published by runtime's `exports`
  (hand-profile, hand-profile-control, hand-mesh-protocol, hand-correction-loader, debug-overlay,
  launch-parameters, cursor-style-labels, controller-mapping, controller-schemas, ...).
- control-panel → app-icon (4), → tools (dev-panel selection, fetch-deps native-deps, vendored stage).
- desktop-package → control-panel (7: packagers types, package-content, build-pipeline, hosted-artifact,
  artifact-zip, target-access, host-package-config).
- Deprecated aliases: sdk (48 one-line shims + index), ui-kit (24 shims of `runtime/src/ui`), react (runtime react +
  sdk, sdk undeclared).
- tools → control-panel (dev-panel, embedded, fetch-deps), tool → tool (name-guard, public-history,
  panel-bootstrap, worktree), native fixtures → control-panel `src` and `test`.
- Tests: control-panel tests → sdk (83), runtime (48), desktop-package (29), embedded (33), tools (9), charts,
  app-icon, ui-kit; sdk/runtime/react/ui-kit tests cross in both directions through shared helpers
  (`sdk/test/fixtures.ts`, `runtime/test/fixtures.ts`, `react/test/fixture.ts`, `charts/test/fake-dom.js`,
  `ui-kit/test/dom-shim.ts`, `control-panel/test/pe.fixture.ts`, `browser-fixture.ts`).
- Resolution: pnpm workspace `packages/*` and `tools/*`, no hoisting; `@app/runtime` resolves from sdk, react,
  ui-kit and runtime only; control-panel, desktop-package, app-icon, charts and tools have no workspace links.
  `tools/dev-panel`, `tools/embedded`, `tools/preview-readme`, `tools/workflow-bootstrap` have no `package.json`.
  Root tsconfig has no `paths`; `packages/react/tsconfig.json` includes sdk `src` directly.

**Not imports (stay as they are, named in the check's data allowlist):** runtime vendoring into apps and snapshots
(`app-runtime.ts`, `runtime-mirror.ts`, `source-staging.ts`), server routes that serve charts and runtime files,
recipe fingerprints of `src` trees (`embedded-inputs.ts`), packager discovery by `package.json`, spawned CLIs and
root scripts (`node packages/control-panel/src/server.ts`), `app-migration-source.ts` type-checking runtime entries,
and tests that read files as fixtures data.

## Goals / Non-Goals

**Goals:** plugins (workspace and embedded) use only `@xr-build/plugin-api`, located as core tells them; core CI
fails when that surface changes without a deliberate update; every package publishes `exports`; every
cross-package import uses them; a boundary test fails on new violations immediately and on any left at the end.

**Non-goals:** no user-visible behaviour change; no npm publishing; no redesign of plugin hook signatures; no
refactor of module internals beyond moving imports; no removal of the deprecated sdk, ui-kit and react aliases.

**Anti-goals:** a plugin that works today breaks between the two merges; an API that re-exports every internal; a
permanent allowlist of import exceptions (the baseline must end empty; only data reads are allowlisted).

## Decisions

1. **Approach: one published plugin API module plus guards** (chosen by the maintainer over injecting a context
   object into every hook, which changes every hook signature for the same protection, and over the module alone,
   which still breaks without warning).
2. **Package and entries.** `packages/plugin-api/package.json`: `@xr-build/plugin-api`, `exports` `.` →
   `index.ts`, `./testing` → `testing.ts`. Workspace dependency on the packages it re-exports. No logic except path
   questions, which are thin wrappers around the owning module so they follow it: `coreNativeDependencyRoot(core,
   workspace)` (`nativeDependencyRoot`), `pluginSdkRoot(core)`, `pluginCmakeVariables({ core, workspace,
   dependencyRoot, bin })` (the same `-D` list `resolvedPluginCmakeVars` builds), `coreVersion(core)`.
3. **Surface = today's uses, nothing more.** The inventory above is the initial list; production uses go in `.`,
   test-only uses (fixtures, `peImports`, `effectiveSettings`, vendor path review generator, desktop staging used by
   plugin tests, recording reader and data path) go in `./testing`. Plugins import the runtime-backed symbols
   (mesh protocol, mesh client, hand visual, panel frame, hand input) from the API, not from the sdk shims.
4. **Versioning.** `PLUGIN_API_VERSION` is an integer, bumped when an export is removed or changes incompatibly.
   Additions do not bump it. A plugin's loader states the export names it needs; the loader fails with "this
   plugin needs <names> from the XR Build plugin API; update XR Build" when any is missing, and with the version
   message when the version is lower than it supports. So both an old core and a removed export give a clear error.
5. **Surface pin.** `packages/plugin-api/api-surface.json` lists every export of both entries with its kind
   (function with `length`, class, constant type). `packages/plugin-api/test/surface.test.ts` loads both entries and
   compares. A difference fails with the exact change and the rule: additions update the file; removals or kind
   changes also need `PLUGIN_API_VERSION + 1` and a plugin update.
6. **How plugins find it.** Core adds `pluginApi` (absolute path of `packages/plugin-api/index.ts`) to every
   argument object it passes to plugin scripts, and passes context to the legacy `packager` export too (as
   `packager.context` set before `prepare`/`build`, so the old shape still works). Core sets `XRB_PLUGIN_API` in the
   panel process and in every plugin or packager process it spawns, and changes `XRB_CORE ??=` to an assignment of
   the running core so a stale shell value no longer wins. `packages/plugin-api/index.ts` is the one core path core
   promises never to move; plugins may fall back to it from a known core folder.
7. **CMake.** Unchanged in core: core keeps passing the four variables. Plugins stop defaulting them (private PR);
   the embedded hand input CMake file requires them and stops with a message naming the variable. `XRB_HOST_DIR`
   defaults are deleted.
8. **Embedded plugins** use the plugin API exactly like workspace plugins (by the passed path or `XRB_PLUGIN_API`),
   because their workspace cannot link core packages and they ship to user workspaces.
9. **Core packages publish entries.**
   - runtime: new entry `./core` (`src/core.ts`) re-exporting exactly the internals control-panel and the
     deprecated aliases need. Its header and `packages/runtime/README.md` state it is core-only and not part of the
     app API; app migration never rewrites to it; `entries.test.ts` keeps forbidding core references in runtime.
   - sdk, ui-kit, react: shims import `@app/runtime`, `@app/runtime/core` or `@app/runtime/ui` by name; react
     declares `@xr-build/sdk`; `packages/react/tsconfig.json` drops the cross-package include. Their own `exports`
     stay `.` (and existing subpaths); the per-file shims stay as files inside their package.
   - app-icon: `exports` `.` → `src/icon.ts`, keeps `bin`. charts: unchanged `.`. desktop-package: `exports` `.` →
     `src/packager.ts`. control-panel: `exports` for what others use: `./packaging` (packagers types, package
     content, build pipeline, hosted artifact, artifact zip, target access, host package config — desktop-package),
     `./dev` (dev workspace, server entry, jobs, env, embedded workspace, service artifacts — tools), `./testing`
     (browser fixture, PE fixture, vendor build fixture).
   - Test helpers move behind `./testing` entries: sdk (`fixtures`, `recording`, `stability`, mesh motion helpers),
     runtime (`fixtures`, `hand-provider-fixtures`), react (`fixture`, `component-app.fixture`), charts
     (`fake-dom`), ui-kit (`dom-shim`), control-panel (above).
   - Tools that others import get a `package.json` with `exports` (dev-panel, embedded) and join the workspace;
     `tools/panel-bootstrap`'s core snapshot rule (workspace exactly `packages/*` and `tools/*`, every `workspace:`
     dependency a graph member) already admits them. Cycles are broken by direction: control-panel imports
     `@xr-build/dev-panel` selection only; dev-panel imports control-panel `./dev`; the dynamic
     `server.ts` → `dev-panel.mjs` import becomes a spawned CLI path (data), as root scripts already are.
10. **Resolution.** Every consumer declares `workspace:*` dependencies; lockfile updated with the repository's pinned
    frozen-install policy. Node resolves workspace links to real paths, so type stripping works (proven today by
    ui-kit tests importing `@xr-build/sdk`). Root tsconfig needs no `paths`.
11. **Boundary test** `tools/module-boundaries` (workspace package, `"test": "node --test"`, so `pnpm -r test` and the
    CI recursive step run it; `ci-policy.test.mjs` updated if the step list changes). It parses every
    `.ts/.tsx/.js/.mjs/.cjs` file under `packages/`, `tools/`, `embedded/`, `native/` and `templates/` (not
    `node_modules`, `dist`, `build`) for static and dynamic imports, `require`, type `import('…')`,
    `new URL('…', import.meta.url)` and `path.join|resolve(<core|REPO|repo>, 'packages/…')`. Violations: a relative
    specifier that leaves its package root into another package or tool; a package specifier whose subpath the
    target's `exports` does not publish; a core path join outside `module-boundaries/data-reads.json`, which lists
    the data reads named in Context with a reason each. Embedded code may reach core only through the plugin API.
    `module-boundaries/baseline.json` records today's violations; the test fails on any violation not in it and on
    any baseline entry that no longer occurs (so it shrinks as work lands). The last task empties it and deletes the
    baseline mechanism.
12. **Recipe fingerprints.** Import edits in recipe files (`browser-build.ts`, `host-build.ts`, portable verifier
    files) change recorded fingerprints; update `embedded-recipe.test.ts` `RECORDED` in the same commit.
13. **Merge order.** Core merges first. The private loader also supports a core without `packages/plugin-api` by a
    legacy adapter that maps each needed export to today's internal path; it is the only file there allowed to name
    core internals, and it is deleted once no supported core lacks the API.

## Approved clarification: embedded-owned tests

The maintainer chose moving tests, not an embedded-testing adapter. Core tests that import embedded owners move to
those owners; mixed page/integration tests split so the core half uses only published entries and the embedded half
lives with its owner. Moved coverage must remain in the explicit embedded CI lane. The bootstrap graph stays isolated,
no import exception is added, and the version-1 plugin API is not widened for tests. A test that cannot be moved or
split without losing its checks is reported by path and reason rather than exempted. This clarifies outcome 8;
the eight delivered outcomes and their order are unchanged.

Final owner integrations use process/HTTP boundaries, not a module adapter: the panel's declared `test:serve` package
script starts its real server on an isolated loopback port using the published development entry. Owner tests use
normal page/API routes; Debug loads the real published `/charts/index.js` browser entry through a loopback-only ESM
loader. No core function bag, owner-module proxy or additional plugin API export is supplied. The embedded CI lane
runs the moved calibration cases with an existing browser; native Debug retains its executable-presence condition.

## Risks / Trade-offs

- `@app/runtime/core` ships inside every vendored app runtime copy. Mitigation: documented core-only, excluded from
  migration and README API lists; runtime entries test asserts apps' templates never import it.
- Moving about 400 import lines risks subtle resolution differences (browser-served files, type stripping). Each
  outcome runs the affected package tests; browser-served runtime files keep their paths (server allowlist).
- Wide fingerprint churn in recipe tests. Accepted; updated alongside.
- A ratchet baseline could become permanent. Mitigation: the final outcome requires it empty and removes it.

## Calls made without the maintainer (please check)

- Test-only plugin uses go in `@xr-build/plugin-api/testing`, pinned like the main entry.
- Additions do not bump `PLUGIN_API_VERSION`; plugins declare needed export names instead.
- The private loader keeps a legacy adapter for cores without the API (so merge order and older installs work).
- Core-only runtime internals go in one `@app/runtime/core` entry rather than many public runtime entries.
- The boundary test starts from a shrinking baseline instead of blocking until every import has moved.
- The deprecated sdk, ui-kit and react aliases stay; only their imports change.
