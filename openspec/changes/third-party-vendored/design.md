## Context

- `third_party/` is git-ignored except `third_party/README.md`. `pnpm fetch-deps` (`tools/fetch-deps`) fills it
  with hash-pinned native binaries (`cef/`, `nlohmann/`, downloads in `third_party/.cache/`); a person may also
  place a reviewed device SDK under `third_party/hand-tracking/sensor`. CI caches the folder by `deps.lock.json`.
- The name guard (`tools/name-guard/name-guard.mjs`) checks every tracked path and every non-binary file's text
  against hashed banned names, in CI (`check`), in the pre-commit hook (`check --staged`) and in the editor hook
  (`hook`). Only the private `.xrbuild/` workspace is excluded (`checksContents`).
- The public-history audit (`tools/public-history/audit.mjs`) scans every reachable blob (also binary blobs, as
  UTF-8 and UTF-16) and every tree path of the published refs with the same hashes and fails on any hit.
- `docs/confidentiality.md` and `openspec/config.yaml` forbid proprietary names in core files and paths outside
  `.xrbuild/`, and say no exception is ever added to pass a check.
- Packages: `package-content.ts` refuses any packaged path segment `third_party` (`BAD_SEGMENT`); the package leak
  gate checks build-tool markers, author paths and credentials. Source export omits `third_party/`.
- `.gitattributes` holds one rule (`.githooks/* text eol=lf`); Windows checkouts use `core.autocrlf=true`.
- First consumer: draft PR 165 (controller models) plans a hash-pinned one-file guard exception
  (`tools/name-guard/vendored.json`) for an upstream licence, and vendors three model profiles (2,395,809 bytes)
  under `packages/xr-controller-models/vendor/` with its own lock and re-vendor script.

## Goals / Non-Goals

**Goals:** one simple rule, `third_party/` = committed and not ours, `.cache/` = fetched and never committed; no
per-file name-guard exceptions, ever; the exemption covers only bytes proven equal to a pinned public upstream
archive; our own code, specs, docs and PR text stay neutral; licence and notice travel with every copy that ships.

**Non-Goals:** vendoring any package in this change; modified or patched upstream files (a patch is our code and
lives outside the area); building vendored source (a later change decides how source is compiled); private,
proprietary or non-redistributable material; changing the private workspace's own `third_party/`.

## Delivery order (person to confirm)

Two pull requests, one concern each, merged in this order:

1. `native-deps-cache` (`chore/native-deps-cache`): fetched native binaries move from `third_party/` to
   `.cache/native-deps/`, with a one-time migration. Pure relocation, no new rule. Planned in D0 below; it becomes
   its own OpenSpec change and draft PR once the split is confirmed.
2. `third-party-vendored` (this PR): `third_party/` becomes tracked, vendored-only, verified by the guard.
3. PR 165 (controller models) rebases after both (and after its own prerequisites), vendoring its package with
   `pnpm vendored add`.

One combined PR is possible (one OpenSpec change covering both), but it mixes a relocation touching CMake, the
panel, worktrees and CI with a new name-guard rule; reviewing and reverting them separately is safer. Until PR 1
merges, this change's tasks do not start.

## D0. Prerequisite: fetched native binaries move to `.cache/native-deps/` (separate PR)

Layout (`.cache/` is git-ignored as a whole):

```text
.cache/
  native-deps/                 core native dependency root (was third_party/)
    cef/                       fetched, hash-pinned (unchanged inside)
    nlohmann/                  fetched, hash-pinned
    .downloads/                fetch-deps download cache (was third_party/.cache/)
    hand-tracking/sensor/      reviewed device SDK a person supplies by hand (was third_party/hand-tracking/sensor)
```

One exported helper `coreNativeDepsDir(repo)` (`.cache/native-deps`) in `tools/fetch-deps` is the only place the
path is spelled in JavaScript; TypeScript callers import it.

Every reader of the core `third_party` path today, and its change:

- `tools/fetch-deps/fetch-deps.mjs`, `sources.mjs`: the core group's root becomes `.cache/native-deps`, its
  download cache `.cache/native-deps/.downloads`. `--output=<dir>` is unchanged. Workspace groups (`--workspace`)
  keep `<workspace>/third_party/`.
- CMake: the default of `XRB_THIRD_PARTY` in `native/host`, `native/provider-session`, `native/plugin-sdk/tests`
  and `native/prerequisite-tests`, and of `XRB_CORE_THIRD_PARTY` in `embedded/plugins/input-hands`, become
  `<root>/.cache/native-deps`. The variable names stay (they name a role, and renaming breaks workspace plugin
  CMake files). `native/cmake/PortableArtifacts.cmake` reads the variable and is unchanged. Each default checks
  for `nlohmann/nlohmann/json.hpp` and fails with "run pnpm fetch-deps" when it is missing.
- `packages/control-panel/src/host-build.ts`: `-DXRB_CORE_THIRD_PARTY` and the default of
  `resolvedPluginCmakeVars` use `coreNativeDepsDir(repo)`; `-DXRB_THIRD_PARTY` for workspace plugins keeps
  `<workspace>/third_party`.
- `extension-catalog.ts`: bundled plugins' `dependencyRoot` becomes `coreNativeDepsDir(core)`; workspace plugins
  keep `<workspace>/third_party`.
- `native-dependencies.ts`: the developer fallback root becomes `coreNativeDepsDir(core)`. The Desktop setup install
  generations under `<workspace>/build/native-deps/d-<key>/n-*` and their receipts are unchanged.
- `host-artifacts.ts`: the product-folder list gains `.cache` next to `third_party`.
- `tools/worktree/worktree.mjs`: the shared dependency tree becomes `.cache/native-deps`; its fetched entries are
  junction-linked from the primary checkout into a new working copy, as `third_party/` entries are today.
  `third_party/` is no longer linked (after PR 2 it is tracked content).
- `embedded/plugins/input-hands/samples/hand-tracking` (`state-paths.mjs`, `bridge/sensor-dependency.mjs`,
  `bridge/readiness.mjs`, `bridge/CMakeLists.txt`, `bridge/README.md`): the device SDK path becomes
  `.cache/native-deps/hand-tracking/sensor`; `.cache` joins the forbidden state roots.
- `tsconfig.json` excludes `.cache`; panel omit lists already skip `.cache`.
- `.github/workflows/ci.yml`: the cache step's path becomes `.cache/native-deps` and its key prefix
  `native-deps-` (one fresh download in CI); CMake steps keep their defaults.
- Tests that build fixtures under `third_party/` (`host-build`, `native-dependencies`, `extension-catalog`,
  `worktree`, `fetch-deps`, `calibration-*`, `dev-prepar*`, `portable-*`) move to the new path.
- Docs: `README.md` (Dependencies), `docs/development.md` (layout, tools, first-run commands, host fallback),
  `docs/desktop-setup.md` (developer fallback wording), `docs/calibration.md` (device SDK row),
  `docs/workspace-split.md`, `docs/embedded-extensions.md`, `embedded/plugins/input-hands/README.md` and
  `DEVELOPMENT.md`, `third_party/README.md` (now: committed upstream material only).

Migration without a re-download:

- `migrateLegacyNativeDeps(repo)` in `tools/fetch-deps` runs first in `pnpm fetch-deps`, in `pnpm worktree add`,
  and before the panel resolves its native dependency root. For each untracked entry of `third_party/` other than
  `README.md` (`cef`, `nlohmann`, `.cache`, `hand-tracking`): when `.cache/native-deps/<name>` does not exist it
  renames the entry there (same volume, no copy; `.cache` becomes `.downloads`) and prints one line, for example
  `moved third_party/cef to .cache/native-deps/cef: fetched dependencies no longer live in third_party/`.
- A junction (an old task worktree's or pool slot's link) is not moved: it is removed as a link and recreated
  under `.cache/native-deps/` pointing at the primary checkout's new location.
- When both places exist it changes nothing, warns once and names both; it never deletes. It never touches a
  tracked path. Hashes are then verified as usual, so a moved folder is reused, not downloaded again.
- Pool slots and existing task worktrees migrate the same way the first time any of those commands runs in them.
- Existing CMake build folders configured by hand keep the old cached `XRB_THIRD_PARTY`; the panel always passes
  it explicitly. Docs say to delete `CMakeCache.txt` or pass `-DXRB_THIRD_PARTY=` once.

Unchanged: the private workspace's own `third_party/` (`<workspace>/third_party/`, LFS-pinned in `.xrbuild`, filled
by `fetch-deps --workspace` from each plugin's `deps.json`), workspace templates' ignore rule, and Desktop setup
generations under `build/native-deps/`.

## D1. Tracked area and ignore rules (this change)

```gitignore
# third_party/ holds committed, unmodified upstream material (tools/vendored); fetched binaries live in .cache/
.cache/
```

- The `third_party/*` and `!third_party/README.md` lines are removed: `third_party/` is tracked. Only the four
  legacy fetched names (`/third_party/.cache/`, `cef/`, `nlohmann/`, `hand-tracking/`) stay ignored, so a checkout
  that has not run the migration yet cannot stage them; they are never valid package ids for that reason.
- The legacy migration (`tools/fetch-deps/native-deps.mjs`) never moves an entry holding `vendored.json`, moves
  nothing when Git cannot list the checkout's tracked files, and keeps Git configuration passed through the
  environment (such as `safe.directory`).
- `third_party/README.md` is our only file in the folder and is name-checked like any core file. Every other
  entry must be a package folder `third_party/<id>/`.
- Fetch-deps no longer writes into `third_party/` (D0), and a leftover untracked entry there is reported by
  `git status` and by the guard in staged mode only if someone stages it.

## D2. Layout and manifest, one per package

```text
third_party/
  README.md                      ours: what the folder is (neutral)
  <id>/                          neutral folder id: ^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$, at most 40 characters
    vendored.json                manifest
    files/                       upstream files byte for byte, upstream relative paths kept
      <upstream path>
```

`vendored.json` (strict: unknown keys, missing keys or wrong types fail):

```json
{
  "version": 1,
  "id": "<id, equals the folder name>",
  "upstream": {
    "name": "<package or project name as published>",
    "url": "<https home page or repository>",
    "version": "<published version or tag>",
    "archive": { "url": "<https archive URL>", "sha256": "<hex of the archive bytes>", "root": "<prefix inside the archive>" }
  },
  "licence": { "id": "<SPDX id>", "file": "<path under files/>" },
  "files": { "<path under files/>": { "size": 123, "sha256": "<hex>" } }
}
```

- One manifest per package, not one global lock: a package is added, updated or removed as one folder, and a
  review sees one self-contained diff.
- `files` lists every file under `files/`, including the licence file. A file's path under `files/` equals its
  path inside the archive after `root`, so "exactly as its authors published it" includes the layout. A consumer
  that needs only part of an upstream package vendors only those entries (the selection is which entries are
  listed, never a rename).
- Upstream-derived fields (`upstream.*`, the `files` keys, `licence.file`) may spell external names; D4 checks them
  against the archive. Our own field (`id`, also the folder name) is name-checked like any core text.
- Allowed licence ids (initial list, person to confirm): `MIT`, `BSD-2-Clause`, `BSD-3-Clause`, `Apache-2.0`,
  `ISC`, `Zlib`, `BSL-1.0`, `CC0-1.0`, `CC-BY-4.0`, `OFL-1.1`, `Unlicense`. Copyleft and non-commercial licences
  are refused.
- Allowed archive hosts (initial list, person to confirm): `registry.npmjs.org`, `codeload.github.com`,
  `github.com` (release assets), `objects.githubusercontent.com`. Archive formats: `.tgz`/`.tar.gz` and `.zip`.

## D3. The name guard: verified exemption, everything else fails

`tools/vendored/vendored.mjs` exports `verifyArea(entries)`, a pure function over `{ path, bytes, mode }` entries
(working tree for `check`, staged blobs for `check --staged`, one commit's tree for the audit). It returns the set
of verified paths and a list of failures. The guard calls it once per run.

Under `third_party/` (except `third_party/README.md`) the guard:

- skips the path and content name checks of a file only when `verifyArea` verified it;
- fails (reported like a name hit, with a reason) when:
  - a file sits outside `<id>/vendored.json` or `<id>/files/**` (our own files never live there);
  - a package has no `vendored.json`, or it is not valid JSON, has unknown or missing keys, or `id` differs from
    the folder name;
  - a file under `files/` is not listed, a listed file is missing, or its size or SHA-256 differs;
  - `licence.file` is not listed, or `licence.id` is not in the allowed list;
  - `upstream.archive.url` is not `https` on an allowed host;
  - a package exceeds the size limits (D5);
  - the folder name or `id` holds a banned name;
  - a tracked entry is a symbolic link or a gitlink.
- In `check --staged` a staged change to any file of a package makes the guard verify that whole package from the
  index, so a commit cannot leave a package half updated.

The editor hook (`hookDecision`) refuses every Write/Edit/MultiEdit of a path under `third_party/<id>/`, whatever
its content: only `pnpm vendored add|update|remove` writes a package. `third_party/README.md` stays editable and
checked. The private `.xrbuild/` exclusion is unchanged. Paths and contents outside the area are checked exactly
as today. There is no per-file exception list, and `tools/name-guard/vendored.json` is never introduced.

## D4. Byte-identical to upstream

- Offline (`pnpm vendored verify`, and every guard run through D3) proves the committed bytes match the manifest.
- Online (`pnpm vendored verify --upstream [<id>...]`) downloads each pinned archive, checks its SHA-256, and fails
  unless every listed file is byte-identical to the archive entry at `root` + path. It caches archives under
  `.cache/vendored/`.
- CI runs `verify --upstream --changed <base>` for every package whose folder changed against the pull request base,
  and `verify --upstream` for all packages in the nightly job. A manifest that points at an archive which does not
  contain the committed bytes therefore cannot merge: private or hand-written text cannot pass as upstream material.
- `verify --upstream` is not part of the pre-commit hook (it needs the network).

## D5. Additions, the re-vendor script and the size guideline

- Only publicly downloadable open-source material under an allowed licence is added. Each addition, update or
  removal is a reviewed pull request step (a consumer PR may include it, as long as the area diff is only what the
  tool wrote).
- `pnpm vendored add <id> --archive <https URL> --name <name> --home <https URL> --version <v> --licence-id <SPDX>
  [--root <prefix/>] [--include <glob>]... [--licence <path>]` downloads the archive, records its SHA-256, copies the selected entries byte for byte into
  `files/`, always includes the licence file (`--licence`, else the first of `LICENSE*`, `LICENCE*`, `COPYING*` at
  the root), and writes `vendored.json`. `pnpm vendored update <id> --archive <url>` re-runs the recorded selection
  against a new archive and rewrites the manifest. `pnpm vendored remove <id>` deletes the folder. The tool never
  edits a file's bytes.
- Size guideline, enforced by D3: at most 4 MiB per file, 8 MiB per package and 32 MiB for the whole area.
  Anything larger, platform-specific native binaries, and anything a build only needs on some machines stays a
  fetched dependency in `.cache/native-deps/` through `fetch-deps`. Numbers to be confirmed by the person.

## D6. Line endings

`.gitattributes` gains `third_party/*/** -text`. Git never converts line endings in a package folder on checkout or
commit, so the recorded hashes hold with `core.autocrlf=true`. A test asserts the attribute resolves to `unset`
for a text-looking path in a package (`git check-attr text`).

## D7. Built apps, packages and the public export

- New helper `stageVendored(id, destination, { include })` in `tools/vendored/stage.mjs`: verifies the package
  (D3), copies the selected listed files plus the licence file into `destination` (a consumer-chosen neutral
  folder, never a `third_party` segment, which packages refuse), and writes `VENDORED-NOTICE.txt` generated from
  the manifest (a name no upstream notice uses) (upstream name, version, URL, licence id, "unmodified"). It returns the written files with hashes for
  the staging inventory. Consumers never copy area files by other means.
- The package leak gate and `package-content.ts` checks stay unchanged and get no exception: staged vendored files
  must pass them like any other output. A test stages a fixture package and runs the gate over it.
- Source export keeps omitting `third_party/`; an exported app gets vendored files only where its own build
  stages them.
- The public-history audit applies D3 per root tree: it reads that tree's manifests, verifies the listed blobs by
  SHA-256 and size, and exempts a blob's contents only when every path it has in the audited trees is a verified
  vendored path, and a path only when it is a verified vendored path. Unverified area files are reported as
  `vendored-unverified`. Everything else is audited as before.
- The private `.xrbuild/` boundary and its export ban are unchanged.

## D8. Neutral wording around vendored material

Our code, tests, specs, docs, commit messages and PR text refer to a vendored package by its neutral `<id>` and by
role ("an open input-profile asset package"). Tests read upstream ids from the committed files rather than
spelling them. The name guard keeps checking all of that.

## D9. Documentation and specs

- `docs/confidentiality.md`: the names rule gains one bullet: unmodified public open-source material in
  `third_party/<id>/`, verified against its manifest and upstream archive, is the only other place external names
  may appear; it is never a place for our own files or private material. The "no exceptions" wording stays true:
  there is no per-file exception.
- `openspec/config.yaml` context: the same rule in one sentence.
- `README.md` Dependencies section and `third_party/README.md`: `third_party/` committed and not ours, `.cache/`
  fetched; the commands.
- `docs/development.md`: the `tools/vendored` entry, the CI step and focused test commands.

## What PR 165 must change to build on this

- Drop its outcome 1 (the guard exception), `tools/name-guard/vendored.json`, its `name-guard` delta and D2 of its
  design; it depends on `native-deps-cache` and this change instead.
- Move the profiles and licence from `packages/xr-controller-models/vendor/` to `third_party/<id>/files/` (for
  example id `controller-profiles`), keeping the upstream archive layout instead of `profile-1..3` folders, added
  with `pnpm vendored add` from the pinned registry tarball. Its `vendor.lock.json`, `scripts/revendor.mjs` and lock
  test are removed (the manifest, `pnpm vendored` and the guard replace them).
- Remove its own `.gitattributes` rule (D6 covers the area) and its own `NOTICE.md` (generated by `stageVendored`).
- `stageControllerModels` calls `stageVendored('<id>', <folder>/app/xr-controllers, { include })` and then writes
  its own `manifest.json`, mapping profile ids to the upstream relative paths read from the staged `profile.json`
  files.
- The package `packages/xr-controller-models` keeps only its staging code and tests (or the stager moves into the
  control panel, PR 165's choice). Its docs and spec say the files come from the vendored area, by id.

## Risks / Trade-offs

- [The area becomes a loophole for private names] -> only bytes equal to a pinned public archive on an allowed host
  are exempt (D4); the editor hook refuses hand writes; our id field is name-checked; reviews see one folder.
- [A malicious or compromised upstream archive] -> the archive hash is pinned; updates are reviewed steps.
- [Network dependence in CI] -> only packages changed by the PR are downloaded; nightly covers the rest.
- [Upstream archive disappears] -> the committed bytes and manifest still verify offline; the online check fails
  and blocks only PRs that change that package until it is re-pinned.
- [Repository growth] -> per-file, per-package and area limits; larger material stays fetched.
- [Licence obligations beyond attribution] -> only the allowed permissive licences; the licence file and a notice
  ship with every staged copy.
- [Move breaks a hand-configured CMake build] -> clear CMake failure message, panel passes paths explicitly, docs.

## Migration Plan

Additive after `native-deps-cache`. The area starts empty: no package is vendored. Rollback: revert; no stored
data changes.

## Open Questions (person to confirm)

1. Two PRs: `native-deps-cache` first, then this one, then PR 165 (D0, Delivery order).
2. Cache location `.cache/native-deps/` with `cef/`, `nlohmann/`, `.downloads/`, and the hand-supplied device SDK
   under `hand-tracking/sensor/` too.
3. CMake variables keep their names `XRB_THIRD_PARTY` / `XRB_CORE_THIRD_PARTY`; only their default paths change.
4. Package folders `third_party/<id>/` with `vendored.json` + `files/`, upstream layout kept.
5. One manifest per package rather than one global lock file.
6. Upstream-derived manifest fields and upstream paths may spell external names (only `id` is ours).
7. Allowed licence list and allowed archive hosts (D2).
8. Size limits: 4 MiB per file, 8 MiB per package, 32 MiB for the area (D5).
9. CI downloads changed packages' upstream archives on every PR; nightly checks all.
10. The editor hook refuses all hand writes under `third_party/<id>/`, including `vendored.json`.
11. The public-history audit gets the same verified exemption, so public export can include the area.
