## Why

The panel prepares many kinds of state before an app can run or be packaged: workspace packages, application
services, native host and plugin builds, prepared runtimes, plugin-declared dependencies and package prerequisites.
Each kind has its own readiness check and its own place in Rebuild, and each caller (the Rebuild needed notice,
Rebuild, Run, preview and Build) decides by its own flags what to check and prepare. Kinds drift apart: workspace
packages were checked by the notice but never prepared or refused by Build, runtimes and plugin dependencies were
checked only when a package resolved, so they failed late. Adding the next kind repeats the problem.

## What Changes

- One list of preparations. Each kind registers a name, a check (ready, or needed with a reason) and a prepare
  step. The Rebuild needed notice, Rebuild itself and the checks before Run, browser actions and Build all go through
  this list; none keeps its own flags. Workspace packages, services, native host and plugins, prepared runtimes and
  plugin dependencies become entries; the dependency entry reuses the check and preparation from
  `plugin-dependency-preparation`, which lands first.
- An action refuses with the reason of the first entry it needs but cannot prepare in its own job, before starting
  that job; the notice names every entry that is not ready.

Location-independent receipts and a development snapshot without kind-specific code are planned in this change's
design as follow-up changes with their own pull requests; this change does not deliver them.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: workspace readiness, Rebuild and the checks before Run and Build use one preparation list.

## Impact

- `packages/control-panel/src`: panel readiness and Rebuild (`panel.ts`), the new preparation list
  (`preparations.ts`) and the runtime preparation check (`delivery-runtime-setup.ts`); the status bar tooltip.
- `GET /api/host` additionally reports `rebuildReasons`, the labels of the entries that are not ready.
- Build refuses while the workspace packages no longer match the lockfile, instead of starting a package job whose
  packager may not load; Rebuild installs them.
- Builds on `plugin-dependency-preparation` (Build prepares declared plugin dependencies); this change lets Rebuild
  and the readiness notice use the same step.
