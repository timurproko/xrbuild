## Why

Modules reach into each other's internals. Workspace plugins import about thirty core source, test and UI files by
path and nine plugin CMake files default core folders from `XRB_CORE`; inside core, packages, tools, embedded plugins
and tests import other packages' `src/` and `test/` files by relative path (about 140 source lines, 250 test lines).
On 2026-12-09 core moved its fetched native dependencies to `.cache/native-deps/` and a workspace plugin that had
computed `<core>/third_party` itself stopped building the next day; nothing failed before a person clicked Build.

The rule this change establishes: **every module publishes an API; other modules use only that API; a change that
breaks a consumer fails in the changing repository's CI.** An owner may then reorganise internals freely.

## What Changes

- New package `@xr-build/plugin-api` (`packages/plugin-api`): the only core surface plugins use. Named exports of
  existing core functions, path questions answered by the owning module (`coreNativeDependencyRoot`,
  `pluginSdkRoot`, `pluginCmakeVariables`, ...), `PLUGIN_API_VERSION`, and a separate `./testing` entry for
  fixtures plugin tests use. Its export surface is pinned in `api-surface.json`; a test fails on any difference.
- Core passes `pluginApi` (absolute module path) to every plugin script it calls and sets `XRB_PLUGIN_API` for every
  plugin process it starts, including packagers that use the legacy `packager` export. `XRB_CORE` and `core`
  arguments stay for compatibility. Plugin C++ builds keep receiving every core path as a CMake variable.
- Core's own embedded plugins move to the plugin API, the same way workspace plugins do.
- Every package under `packages/` publishes an `exports` map. `@app/runtime` gains one core-only entry,
  `@app/runtime/core`, for the runtime internals the control panel needs, documented as not part of the app API.
  Packages whose test helpers other packages use publish a `./testing` entry.
- A module boundary test, run by `pnpm test` and CI, fails on any import that leaves its package root into another
  package's files, any package import of an unpublished subpath, and any `path.join(<core>, 'packages/...')` load
  outside the allowed data reads. It starts from a recorded baseline of today's violations that may only shrink;
  this change ends with the baseline empty.
- All existing cross-package imports in core source, tools, embedded code and tests move to published entries.
- The private plugin repository migrates in its own pull request (`refactor/plugin-core-api`): one shared loader,
  plugins on the API, CMake defaults removed, and a boundary test in its CI. Core merges first; the loader also
  supports cores without the API, so either order keeps plugins working.

## Capabilities

### New Capabilities

- `plugin-api`: the published, versioned, surface-pinned core API for plugins, and how plugins are given it.
- `module-boundaries`: packages publish entries; cross-package imports use only them; the boundary test.

### Modified Capabilities

- None. Behaviour for users, packages and apps is unchanged.

## Impact

- New: `packages/plugin-api/`, `packages/*/package.json` `exports` and workspace dependencies, `pnpm-lock.yaml`,
  boundary test and baseline, CI step list (and `tools/pr-automation/ci-policy.test.mjs`).
- Changed imports across `packages/*`, `tools/*`, `embedded/plugins/*`, `embedded/projects/*` tests and
  `native/prerequisite-tests`. Recorded recipe fingerprints (`embedded-recipe.test.ts`) update where an import line
  in a recipe file changes.
- Docs: `docs/embedded-extensions.md` (plugin authors use the plugin API), `docs/development.md` (boundary rule).
