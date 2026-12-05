## Why

The panel prepares many kinds of state before an app can run or be packaged: workspace packages, application
services, native host and plugin builds, prepared runtimes, plugin-declared dependencies and package prerequisites.
Each kind has its own readiness check, its own place in Rebuild and its own receipt that records absolute paths and
the core checkout that made it. The development snapshot copies a workspace to another folder, so it carries one
rewrite per kind, and any kind without one fails only there: a plugin built with another SDK stopped preparation,
missing workspace packages hid a platform packager, and an unprepared plugin dependency failed a package build in
every new snapshot. Adding the next kind repeats the problem.

## What Changes

- One list of preparations. Each kind registers a name, a check (ready, or needed with a reason) and a prepare
  step. The Rebuild needed notice, Rebuild itself and the checks before Run and Build all go through this list;
  none keeps its own flags. Workspace packages, services, native host and plugins, prepared runtimes and plugin
  dependencies become entries; the dependency entry reuses the check and preparation from
  `plugin-dependency-preparation`, which lands first.
- Location-independent receipts. One shared receipt format records paths relative to the root that owns them and
  a hash of the inputs that made the result (sources, SDK headers, lockfiles, toolchain). A receipt is valid when
  its inputs still match, wherever the folder lives. Current receipts stay accepted until each kind is rebuilt once.
- A development snapshot with no kind-specific code. Preparation copies sources, settings and existing output,
  then runs the same readiness check as a normal workspace; whatever is not ready shows as Rebuild needed, as in a
  fresh checkout. The per-kind rewrites of native receipts, prepared runtimes, saved paths and package metadata are
  removed.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: workspace readiness, Rebuild and the development snapshot use one preparation list and
  location-independent receipts.

## Impact

- `packages/control-panel/src`: panel readiness and Rebuild, host and plugin artifacts, service artifacts, prepared
  runtimes, project outputs, package prerequisites and the development snapshot.
- Existing workspaces keep working: current receipts are read until replaced; the first Rebuild after upgrading
  writes the new format.
- Builds on `plugin-dependency-preparation` (Build prepares declared plugin dependencies); this change lets Rebuild
  and the readiness notice use the same step.
