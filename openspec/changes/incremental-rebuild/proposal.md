## Why

Editing one file can make the panel prepare far more than that file affects. Two causes were traced in the code on `main`
(details in `design.md`):

- Application services and embedded working copies use one fingerprint over the whole `embedded/` tree plus five
  core packages. A style edit in one app marks every activated service, and every other app's working copy, as
  changed.
- Native preparation is all or nothing. Header Rebuild always runs the host build and every plugin build; one
  plugin whose newest source file has a later timestamp than its output marks the whole native set outdated, and
  the automatic preparation before Run then builds the host and all plugins.

The source analysis (`XR Build: architecture analysis and proposed rebuild plan`) did not measure the original
wait, so this change is judged by command counts, not by a time target. The document proposes three outcomes; the
first, live reload of the panel UI in development, is the separate change `dev-panel-reload` (#134).

## What Changes

- **App and service reuse.** Each managed app and the activated services get their own input set: their own files,
  the packages they actually depend on, their recipe, pins and consumed build settings. An edit outside that set
  leaves them ready. Unknown inputs stay conservative. Explicit app Rebuild stays forced and Publish stays fresh.
- **Selective native builds.** The host, each plugin and each declared native contribution get a separate decision
  from source bytes and membership, compiler and generator identity, configuration, SDK and pins. Rebuild and the
  preparation before Run build only the units that are not ready. The explicit host build command stays as the
  forced recovery path.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `control-panel`: per-app and per-service input sets, and per-unit native decisions.

## Impact

- `packages/control-panel/src`: `embedded-inputs.ts`,
  `service-artifacts.ts`, `embedded-workspace.ts`, `embedded-project-state.ts`, `embedded-project-output.ts`
  (reuse); `host-build.ts`, `host-artifacts.ts`, `plugin-artifacts.ts`, `update-rebuild.ts` and the Rebuild path
  in `panel.ts` (native).
- Unchanged: the plugin C ABI, private workspace scripts, release and signing, package verification, published
  output, the default Run mode, and CI build and test commands. No new build system and no shared or remote cache.
- An existing build record that cannot prove its inputs causes one fresh build of that unit.
- Coordination with open pull requests (`design.md`, "Open pull requests"): both outcomes start after #130 merges
  and after #131 has delivered its preparation list and receipt format, and they supply input sets and unit
  granularity to that list instead of adding a second mechanism. No file overlap with #134.
