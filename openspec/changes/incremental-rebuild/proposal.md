## Why

Editing one file can make the panel prepare far more than that file affects. Three causes were traced in the code
on `main` (details and line references in `design.md`):

- The panel serves its own browser assets as plain static files with no watcher, so a stylesheet or script edit is
  only visible after a manual page reload, even in the development panel.
- Application services and embedded working copies use one fingerprint over the whole `embedded/` tree plus five
  core packages. A style edit in one app marks every activated service, and every other app's working copy, as
  changed.
- Native preparation is all or nothing. Header Rebuild always runs the host build and every plugin build; one
  plugin whose newest source file has a later timestamp than its output marks the whole native set outdated, and
  the automatic preparation before Run then builds the host and all plugins.

The source analysis (`XR Build: architecture analysis and proposed rebuild plan`) did not measure the original
wait, so this change is judged by command counts, not by a time target.

## What Changes

- **Live reload in the development panel.** Only when the panel runs in developer mode, it watches its own browser
  assets. A changed stylesheet is swapped in place; a changed page or script offers a refresh, and refreshes by
  itself only when no job runs and no form has unsaved input. Ordinary launches get no watcher. Server-side
  changes still need Restart.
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

- `control-panel`: development-panel asset reload, per-app and per-service input sets, and per-unit native
  decisions.

## Impact

- `packages/control-panel/src`: `server.ts`, `http.ts` and `ui/` (reload); `embedded-inputs.ts`,
  `service-artifacts.ts`, `embedded-workspace.ts`, `embedded-project-state.ts`, `embedded-project-output.ts`
  (reuse); `host-build.ts`, `host-artifacts.ts`, `plugin-artifacts.ts`, `update-rebuild.ts` and the Rebuild path
  in `panel.ts` (native).
- Unchanged: the plugin C ABI, private workspace scripts, release and signing, package verification, published
  output, the default Run mode, and CI build and test commands. No new build system and no shared or remote cache.
- An existing build record that cannot prove its inputs causes one fresh build of that unit.
- Coordination with open pull requests (`design.md`, "Open pull requests"): outcome 1 is independent; outcomes 2
  and 3 start after #130 merges and after #131 has delivered its preparation list and receipt format, and they
  supply input sets and unit granularity to that list instead of adding a second mechanism.
