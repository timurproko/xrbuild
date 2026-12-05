## Context

`deps.json` lists a plugin's dependencies (`id`, `kind`, `dest`, and a source for fetched kinds); `deps.lock.json`
pins archives by hash and directory dependencies file by file. `plugin-payload.ts` projects payload entries
`from: "dependency:<id>"` out of `dependencyRoot/<dest>` and refuses any file without a matching pin, but only while
resolving, so a missing directory surfaces as `ENOENT` mid-Build. `delivery-runtime-setup.ts` already runs a plugin's
declared `delivery-runtime-setup` export for a missing runtime generation before resolution and re-checks the result.

## Goals / Non-Goals

**Goals:**

- Build never fails mid-resolution because a declared dependency was not prepared.
- The plugin that declares a dependency prepares it; the core only checks pins and orders the work.
- The same behaviour in every workspace and development snapshot, with no plugin name in the core.

**Non-Goals:**

- Fetching dependencies in the core from URLs (fetched kinds keep using the existing fetch tooling).
- Changing pins, reviews or the leak gate; prepared files must match the committed pins exactly.
- Preparing dependencies from Rebuild; the shared preparation list (workspace-preparation) covers that later.

## Decisions

1. **Export name and contract.** `delivery-dependency-setup` in `xrb-plugin.json` `exports`, a module with
   `prepare({ dependency: { id, kind, dest }, sourceRoot, dependencyRoot, userRoot, core, workspace, log, signal })`.
   It writes `dependencyRoot/<dest>` and returns when done. The core then checks every pinned file of that
   dependency; any mismatch fails Build with the first mismatching file. Mirrors the runtime-generation contract so
   plugins implement one pattern.
2. **When it runs.** In the package job, after runtime preparation and before resolution, only for dependencies
   projected by payload entries of plugins the app uses. Unused plugins and unused dependencies are not touched.
3. **Check.** Present when `dependencyRoot/<dest>` exists as a plain directory (or file for file kinds) and every
   pinned member hashes to its pin. Extra files are not allowed into the payload anyway; the check reads only pins.
4. **No preparation declared.** Build refuses before resolution: `<plugin>: dependency <id> is missing; prepare it
   with the plugin's documented step`. The plugin's README remains the source of that step.
5. **Concurrency.** A per-`dependencyRoot/dest` lock, like runtime preparation; a second Build waits and re-checks.

## Risks / Trade-offs

- [A first Build can download large archives] → The plugin logs size and source before fetching; Build shows it in
  the job output and the title progress. Plugins should reuse archives their runtime install already downloaded.
- [A plugin's preparation writes the wrong bytes] → The pin check after preparation refuses them; nothing reaches the
  payload unpinned.

## Migration Plan

Additive: plugins without the export get only the earlier refusal. The private hand-mesh plugin adds the export in
its repository after this merges. Rollback is reverting this change.

## Code map (start here)

- `packages/control-panel/src/delivery-runtime-setup.ts`: the pattern to mirror. `prepareDeliveryRuntimes(owners, use,
  context)` groups owners, skips unused nodes, imports the plugin export through `resolvePluginModule`, runs one
  preparation per key at a time and re-checks. Add `prepareDeliveryDependencies` beside it (new file
  `delivery-dependency-setup.ts`) with the same shape and export name constant `DELIVERY_DEPENDENCY_SETUP_EXPORT`.
- Call sites: `packages/control-panel/src/panel.ts`, both places that call `prepareDeliveryRuntimes` (the package job
  in `packageBuild` and source export, search for `prepareDeliveryRuntimes(`). Call the new step right after it,
  with the same owners (`deliveryOwners(...)`).
- Which dependencies an owner uses: the plugin's payload declaration (`xrb-mesh-payload.json`, or the payload file
  `plugin-payload.ts` reads) lists entries `from: "dependency:<id>"`. Read them the way `plugin-payload.ts` does
  (around `entry.from.startsWith('dependency:')`); resolve `dest` with `dependencyProjection` from
  `dependency-payload.ts` and pins from the owner's `deps.lock.json` (directory members keyed by
  `dependencyMember(...).key`, archives by `archive:<id>` plus `.fetched-sha256`).
- Pin check: reuse `digest` from `package-content.ts`; check only pinned members, refusing links and non-files as
  `plugin-payload.ts` does.
- Tests: extend `test/delivery-runtime-setup.test.ts`'s fixture style in a new `test/delivery-dependency-setup.test.ts`
  (fixture plugin with `deps.json`, `deps.lock.json`, a payload entry and an export that writes the files; cases:
  prepared and continues, no export refuses before resolve, wrong bytes fail naming the file, unused plugin untouched,
  concurrent Builds share one preparation).
- Docs: `docs/delivery-prerequisites.md` describes `delivery-runtime-setup` (around "Resolution never prepares
  anything"); add the dependency export there. Unlike runtime setup, which uses only files on this machine, a
  dependency preparation may download; it must log size and source first.
- Name rule: no plugin or vendor name in core code, tests or docs (`docs/confidentiality.md`); use made-up names such
  as `surface` or `tracker` in fixtures.

## Follow-up outside this repository

The private hand-mesh plugin implements the export by wrapping its supplier tool (`setup/supplier-files.py`) and
reusing archives its runtime install downloaded; that is a separate pull request in the private repository.

## Open Questions

None.
