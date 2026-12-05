## Why

A plugin can declare dependencies in `deps.json`, pinned file by file in `deps.lock.json`, that its package payload
projects from the workspace's dependency root. Nothing prepares them: a dependency produced by the plugin's own
tooling, such as a supplier projection, exists only where an author ran that tool by hand. Every other workspace and
every development snapshot then fails Build in the middle of resolution with a missing-path error, although the
plugin knows how to make the files. Build already asks a plugin to prepare a missing runtime generation before
resolving; declared dependencies have no such step.

## What Changes

- Before resolving a package, Build checks every declared dependency of the plugins the app uses: present under the
  dependency root and matching its pins.
- A missing or mismatched dependency is prepared in the same Build job by the plugin that declares it, through a
  new declared export, then checked again against its pins. Build logs what it prepares, including download size
  and source when the plugin reports them, and continues.
- A dependency whose plugin declares no preparation stops Build before the package job resolves, naming the
  dependency, its plugin and what to run, instead of failing with a missing path.
- One preparation per dependency runs at a time; a second Build waits for its result.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `build-pipeline`: Build prepares missing declared plugin dependencies before resolving, as it does for runtime
  generations.

## Impact

- `packages/control-panel/src`: a dependency preparation step beside `delivery-runtime-setup.ts`, called from the
  package job before resolution.
- Plugin contract: a new optional export in `xrb-plugin.json` `exports`; plugins without it behave as today except
  for the earlier, clearer refusal.
- Private plugins implement the export in their own repository; no plugin name enters the core.
