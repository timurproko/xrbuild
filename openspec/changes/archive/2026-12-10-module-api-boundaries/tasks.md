## 1. A boundary test fails CI on new cross-package internal imports, from a shrinking baseline

- [x] 1.1 `tools/module-boundaries/` workspace package (`@xr-build/module-boundaries`, `"test": "node --test"`), no dependencies beyond Node and the repository's TypeScript for parsing.
- [x] 1.2 Scanner: walk `packages/`, `tools/`, `embedded/`, `native/`, `templates/` sources (skip `node_modules`, `dist`, `build`, `.artifacts`); collect static/dynamic imports, `require`, type `import('…')`, `new URL('…', import.meta.url)` and `path.join|resolve(<core|REPO|repo|CORE>, 'packages/…')` calls with file and line.
- [x] 1.3 Rules: relative import leaving its package root into another package or tool; package import of a subpath not in the target's `exports`; core path join not listed in `data-reads.json`; embedded code reaching core other than through the plugin API.
- [x] 1.4 `data-reads.json`: each allowed data read (runtime vendoring, served files, recipe fingerprints, packager discovery, spawned CLIs, migration type check, fixture data reads) with a reason.
- [x] 1.5 `baseline.json` generated from today's tree; the test fails on a violation not in it and on a baseline entry that no longer occurs, printing the exact lines and how to update.
- [x] 1.6 Tests with fixture trees for every rule, the data allowlist and both baseline failures; CI runs it through the recursive package test step (update `tools/pr-automation/ci-policy.test.mjs` only if the step list changes).

## 2. Core publishes the versioned plugin API package with its export surface pinned by a test

- [x] 2.1 `packages/plugin-api/` (`@xr-build/plugin-api`): `index.ts`, `testing.ts`, `exports` `.` and `./testing`, workspace dependencies on the re-exported packages, `PLUGIN_API_VERSION = 1`.
- [x] 2.2 Main entry: every production symbol of the design's inventory, imported from the owning modules; runtime-backed symbols from `@app/runtime` entries, not sdk shims.
- [x] 2.3 Path questions: `coreNativeDependencyRoot`, `pluginSdkRoot`, `pluginCmakeVariables` (shares its code with `resolvedPluginCmakeVars`), `coreVersion`.
- [x] 2.4 Testing entry: the test-only symbols and fixtures of the inventory (PE and vendor build fixtures, recording reader and data folder, `peImports`, `effectiveSettings`, vendor path review generator, desktop staging).
- [x] 2.5 `api-surface.json` and `test/surface.test.ts`: compare names and kinds of both entries; the failure message states the update and version rule.
- [x] 2.6 Tests: each path question returns what the owning module returns for a checkout and for a prepared native dependency cache; `pluginCmakeVariables` equals `resolvedPluginCmakeVars` for the same plugin.
- [x] 2.7 `docs/embedded-extensions.md`: plugin authors use only the plugin API, how to locate it, the version and required-exports rule.

## 3. Core hands every plugin script and process the plugin API location and the running core

- [x] 3.1 Add `pluginApi` to the argument objects of `delivery-runtime-setup`, `delivery-dependency-setup`, mesh setup `plan`/`status`/`refresh`/`install` and packager context.
- [x] 3.2 Legacy `packager` exports receive the same context (set before `prepare`/`build`) so packagers stop reading `XRB_CORE` at load.
- [x] 3.3 Panel sets `XRB_PLUGIN_API` and assigns `XRB_CORE` to the running core (no `??=`); dev snapshot and embedded test environments set both consistently.
- [x] 3.4 Tests: each hook receives `pluginApi` pointing at an importable module whose `PLUGIN_API_VERSION` is 1; a stale shell `XRB_CORE` no longer wins.

## 4. Core's embedded plugins and their tests reach core only through the plugin API

- [x] 4.1 Hand input `build.mjs` and the bridge `build.mjs` use `pluginCmakeVariables`, `findCmake`, `visualStudioGenerator` and the other needed exports from the API (add them to the surface if missing).
- [x] 4.2 Headset packager uses the API's icon export; debug plugin reads `dom-controls.js` through an API path question or moves the read to its own copy.
- [x] 4.3 Hand input `CMakeLists.txt` requires the passed variables and stops with a message naming the missing one; no `$ENV{XRB_CORE}` defaults.
- [x] 4.4 Embedded tests and the hand tracking sample `typecheck.mjs` use the API or its testing entry instead of core paths.
- [x] 4.5 Remove the corresponding baseline entries; embedded suite passes.

## 5. Every core package publishes the entries other packages use, including core-only runtime and testing entries

- [x] 5.1 runtime `./core` entry (`src/core.ts`) with exactly the internals control-panel and the aliases need; header and README mark it core-only; `entries.test.ts` asserts templates and embedded projects never import it.
- [x] 5.2 `exports` for app-icon (`.`), desktop-package (`.`), control-panel (`./packaging`, `./dev`, `./testing`), plus `./testing` entries for sdk, runtime, react, charts and ui-kit helpers.
- [x] 5.3 `package.json` with `exports` for `tools/dev-panel` and `tools/embedded`; workspace dependencies declared by every consumer; lockfile updated with the pinned frozen-install policy.
- [x] 5.4 Tests: each new entry resolves from a consumer with `import.meta.resolve`; panel-bootstrap core snapshot accepts the graph.

## 6. The deprecated sdk, ui-kit and react aliases import the runtime only through its published entries

- [x] 6.1 sdk shims and index import `@app/runtime`, `@app/runtime/core` or other runtime entries by name.
- [x] 6.2 ui-kit shims import `@app/runtime/ui` entries; react imports runtime react and `@xr-build/sdk` by name and declares it; drop the sdk include from `packages/react/tsconfig.json`.
- [x] 6.3 Server `/sdk/*.js` routes and the workspace `jsconfig.json` paths keep serving the same files.
- [x] 6.4 Remove the corresponding baseline entries; sdk, ui-kit and react tests pass.

## 7. Control panel, desktop packager, tools and native fixtures import other packages only through published entries

- [x] 7.1 control-panel → `@app/runtime`/`@app/runtime/core`, `@xr-build/app-icon`, `@xr-build/dev-panel`, `@xr-build/fetch-deps`, `@xr-build/vendored`.
- [x] 7.2 desktop-package → `@xr-build/control-panel/packaging`.
- [x] 7.3 tools → `@xr-build/control-panel/dev` and tool packages by name; `server.ts` starts the dev panel by its CLI path instead of importing it.
- [x] 7.4 native prerequisite fixtures → control-panel `./testing`.
- [x] 7.5 Update recipe fingerprints in `embedded-recipe.test.ts`; remove the corresponding baseline entries; targeted control-panel, desktop-package and tool tests pass.

## 8. Cross-package tests use published testing entries, and the boundary baseline is empty and removed

- [x] 8.1 Move every cross-package test import to the owning package's `.` or `./testing` entry, including runtime ↔ sdk helper reversal and embedded tests.
- [x] 8.2 Baseline empty; delete `baseline.json` and its code path so any violation fails.
- [x] 8.3 `docs/development.md`: the module boundary rule, the entries each package publishes, and how to add one.
- [x] 8.4 Approved clarification: move embedded-owned tests to their owners with CI coverage; split mixed page tests without widening the plugin API, adding an adapter or changing the bootstrap graph. Report any test that cannot retain its checks.
