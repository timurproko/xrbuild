## Context

The Rebuild job maps to the preparation request `{ action: 'rebuild', native: true, force: true }` (`panel.ts`).
With `force` the `native` entry answers "not ready" without looking (`check` in `panel.ts`), so `rebuildHost` runs.
`cmakeBuild` configures whenever it is passed variables, which is always. `rebuildCoreHost` then copies the whole
release folder into a new `r-*` runtime and runs `verifyPortableNativeRuntime` over it, whatever the compile did.

Application components are different: they are rebuilt only when `embeddedServiceReadiness` reports `needsBuild`.
But each rebuild installs into `npm_config_store_dir = <generation>/store`, a new empty folder, so pnpm downloads
every package ("reused 0, downloaded 90").

Measured parts of one Rebuild (see `rebuild-benchmark`): toolchain discovery and build-tree scan 9 s, configure and
no-op compile 5 s, runtime copy and verification 25 s, native plugins 4 s, package install 9 s.

## Goals / Non-Goals

**Goals:** a Rebuild with nothing to do ends in seconds; a component rebuild does not download packages; no
weaker check anywhere.

**Non-Goals:** rebuilding only the changed package (the next change, `rebuild-changed-part`); hot reload; changing
when application components count as stale.

## Decisions

### D1. Rebuild asks the freshness check; Rebuild all forces

`host-rebuild` becomes `{ action: 'rebuild', native: true }`. The `native` entry then uses `nativeRebuildNeeded()`:
the host receipt's content fingerprint of the host sources, and each plugin's source times against its last
successful build. That is exactly what Run trusts before every launch today. When it is current the job writes
`Host and plugins are current: skipped.`

`POST host/rebuild` accepts `{ "all": true }`, which keeps `force: true` and also rebuilds application components
when their fingerprint matches. The app menu shows **Rebuild all** under Rebuild; the status bar and the Rebuild
needed toast keep offering plain Rebuild. Rebuild all uses the same job kind, dialog, guards and cancel path.

Alternative considered: keep forcing and only make the forced path cheaper. Not chosen: 9 s of discovery and scans
and 4 s of plugin configuration would remain on every press.

### D2. An unchanged host output keeps its runtime

After a successful compile `rebuildCoreHost` computes `portableNativeFingerprint(releaseDir)`, which hashes content
and does not depend on the folder. When the current receipt is complete, its `portableOutput` equals that value and
its runtime folder still matches the receipt's `output` (the check `resolvedHostPaths` already makes), the function
writes a new receipt with the new `inputs` and the same `runtime`, `output` and `portableOutput`, and skips the
copy and `verifyPortableNativeRuntime`. The log says `Host output is unchanged: keeping runtime <r-id>.`

Anything else (no receipt, another portable policy, a missing or changed runtime) publishes a new runtime as today.

### D3. One package store per lock file

The store moves from `<generation>/store` to `build/embedded/e-<core key>/store-<key>`, where `<key>` is the first
20 hex digits of the SHA-256 of the embedded lock file's bytes and the pinned package manager. Every caller of
`prepareEmbeddedSnapshot` (application components, embedded project builds and working copies) uses it.

- Install runs `--offline` when the store holds a `complete` marker written after an earlier successful install
  with the same key, and online otherwise. A failed offline install removes that store folder and installs online
  once; a second failure fails the job as today.
- `--frozen-lockfile --ignore-scripts --ignore-pnpmfile` and `package-import-method=copy` stay, so a generation
  still contains only plain single-link files and the existing post-install inspection stays valid.
- pnpm verifies a stored file against its recorded checksum when the file changed after it was stored; a test
  damages a stored file and requires the install to repair or refuse it. If pnpm lets it through, the plan adds
  an own check of the store's index before an offline install.
- pnpm's store is safe for concurrent installs; the existing operation and project build locks stay as they are.

Alternative considered: copy `node_modules` from the previous generation. Deferred to `rebuild-changed-part`,
which reuses generations anyway.

### D4. Cache cleanup knows the stores

`cache-maintenance.ts` lists `store-*` folders in the embedded state root. The one of the current lock file is
kept; others are offered as obsolete owned state with their size. Stores left inside old generations are removed
with their generation, as today.

## Risks / Trade-offs

- Host skipped although it changed → the check is the content fingerprint Run already relies on; Rebuild all
  compiles and publishes regardless.
- Plugin freshness is time based → unchanged from today's Run; a file restored with an old time is not noticed,
  and Rebuild all covers it.
- A damaged shared store → D3's retry with a fresh store, and the installed tree is fingerprinted as today.
- People expect Rebuild to redo everything → the log names each skipped step, and Rebuild all is one menu entry away.

## Implementation notes

Decisions taken during implementation, in the spirit of D1–D4:

- **Rebuild all lives at the end of the panel menu.** Since #151 the menu holds no Restart, Rebuild or Update (they live
  in the status bar), so there is no Rebuild entry to put it under. Rebuild all ends the menu after a separator, on the
  panel's own origin only (a tool on another origin shows no Rebuild all); its `?maintenance=rebuild-all` link works
  like the other maintenance links. It is the one maintenance entry in the menu because the status bar shows Rebuild
  only while something is stale, and Rebuild all is wanted exactly when nothing is.
- **What `force` means now.** `force` is set only by Rebuild all. Behaviour that used to hang on `force` but belongs to
  every Rebuild keys on `action: 'rebuild'` instead: installing components that are declared but not installed, and
  restarting the panel after the job to load changed plugin code. Skipped steps are named through a `current` line on
  the preparation entry: `Application components are current: skipped.` and `Host and plugins are current: skipped.`
- **Rebuild all forces components and native output, not workspace packages.** The proposal defines Rebuild all as
  what Rebuild did before, and that never reinstalled current workspace packages (doing so would also restart the panel
  after every Rebuild all). The spec requirement now says "application components and the host and plugins" instead
  of "every entry".
- **D2 compares the portable fingerprint read before the build.** `rebuildCoreHost` reads the runtime it may keep
  (`reusableHostRuntime`: a complete receipt for this core, source and portable recipe whose runtime still matches its
  output and portable fingerprints) before it marks the receipt as building. The checks are the ones
  `resolvedHostPaths` makes, now shared as `completeHostReceipt` and `verifiedHostRuntime`; only the source fingerprint
  may differ. The final `writeHostReceipt` checks the kept runtime against both fingerprints again. The producer pin
  (`REVIEWED_PREREQUISITE_PRODUCER`) was re-reviewed for this, with a note: no recipe change.
- **D2 does not apply to a comment-only host source change.** Benchmark case 5 publishes a new runtime on every run:
  `app-host.exe`, its PDB and map, and `host-tests.exe` differ after a comment is appended to `app_icon.cpp`, because
  the PDB records source checksums and the exe carries the PDB's signature. Changing link options to avoid this would
  change the build recipe, which this change does not do. D2 does apply whenever the compiled bytes are equal, which
  is the case for Rebuild all with unchanged sources (measured below) and for input changes that compile to the same
  files.
- **pnpm installs a damaged stored file.** As D3 anticipated, the test that damages a stored file showed that pnpm 9's
  offline install copies it without re-hashing. So before an offline install the runner checks every stored file
  against its content address (pnpm names each file under `v3/files/<2 hex>/` by the SHA-512 of its content; `-exec`
  marks executables, `-index.json` files are the indexes). A mismatch, an unexpected entry or a non-plain file counts
  as damage: the store is removed and the install runs online once, as for a failed offline install. A file the store
  lacks makes the offline install fail, with the same recovery.
- **Generations made before this change keep their own store.** A working generation that already has `<work>/store`
  (an existing working copy) keeps installing from it, so its `node_modules` keep matching the store pnpm recorded.
  New generations use `store-<key>` of the embedded state root of the workspace they are installed for; an embedded
  working copy's root is its projects workspace. The complete marker is `.xrb-store-complete.json` with the key.
- **Cache cleanup names stores with generations.** `GET plugins/cache` lists other lock files' `store-*` folders as
  candidates and the current one as retained; `DELETE plugins/cache` accepts their names in `generations` beside
  `w-*` names, with the same review revision, lock and quarantine rules.
- **The benchmark follows plain Rebuild.** `rebuild-bench.ts` now runs the native step only when
  `resolvedHostFreshness` reports missing or outdated output, as `nativeRebuildNeeded` does, and writes the same
  skipped lines. Rebuild all's native step is measured separately below.

Added in the review fix round (after finalization):

- **Plain Rebuild keeps plugin contributions current.** A plugin's `native-rebuild` contribution (the camera bridge of
  `input-hands`) used to run on every Rebuild, inside the native step. Its readiness (bridge missing or built for other
  sources) is not part of the host and plugin freshness, and the Cameras page's recovery points at Rebuild, so skipping
  the native step left that recovery doing nothing. A contribution module may now export a passive
  `nativeCurrent(context)` (`{ current, reason }`); for Rebuild only, when the host and plugins are current, the native
  entry asks each selected contribution in a fresh worker (`staleContributions`, no toolchain discovery) and, if one is
  not current, runs the contributions alone (`RebuildOptions.contributionsOnly`: no host configure or compile, no
  native plugins) after the toolchain step. A contribution without `nativeCurrent`, or whose check fails, counts as not
  current, so it still runs on every Rebuild as before. Run, Build and startup do not ask contributions: their checks
  are unchanged. The producer pin was re-reviewed for `contributionsOnly`.
- **A shared store has its own lock.** Project builds and working copies hold other operation locks than the core's, so
  two jobs can install from one store. An install now holds `store-<key>.lock` (an owned lock beside the store, so
  renewing the store never removes it) around the damage scan, the install, the renewal and the complete marker; a
  second install waits for it (with a log line, cancellable, at most 15 minutes) instead of failing. A lock left by a
  process that no longer runs is replaced; an unreadable one fails. Cache cleanup lists a locked store as retained ("in
  use by an install") and takes the store's lock, without waiting, before it moves a store into quarantine. The damage
  scan skips pnpm's in-progress files (`<content address><pid><thread>`, with `x` for executables, and `_tmp_*`), which
  an interrupted install can leave behind.

## Measured results

`XRB_BENCH_ROOT=<empty folder> node packages/control-panel/test/fixtures/rebuild-bench.ts`, all five cases, three runs
per case, medians in seconds; same machine and settings as the `rebuild-benchmark` baseline (Intel Core Ultra 9 275HX,
Windows 11 10.0.26300, Visual Studio 2022 Build Tools, Node v24.21.0, Microsoft Defender real-time protection off).
Before is the #154 baseline at `cd24a549`; after is this change at `c83a4f6e`.

| Step | 1 first build | 2 nothing changed | 3 plugin file | 4 app file | 5 host source |
| --- | ---: | ---: | ---: | ---: | ---: |
| **checks** | 0.0 → 0.0 | 1.5 → 2.1 | 1.4 → 2.1 | 1.4 → 2.0 | 1.4 → 1.5 |
| **application components** | 24.7 → 25.3 | — | 24.3 → 22.8 | 24.0 → 22.5 | — |
| component install | 8.6 → 8.7 | — | 8.7 → 6.5 | 8.4 → 6.4 | — |
| **host and plugins** | 193.9 → 191.2 | 42.5 → skipped | 42.5 → skipped | 43.1 → skipped | 43.8 → 45.9 |
| host compile | 144.9 → 143.0 | 4.2 → — | 4.1 → — | 4.0 → — | 6.2 → 6.3 |
| host portable verification | 31.9 → 32.8 | 31.5 → — | 31.6 → — | 32.5 → — | 30.7 → 32.3 |
| **total** | 218.6 → 216.2 | 44.0 → **2.1** | 68.3 → **24.8** | 68.3 → **24.6** | 45.2 → 47.3 |

Runs of one case varied by at most 3.5 s (case 5 run 1, the first compile after the edit). What the numbers say:

- With nothing changed, a Rebuild now ends in about 2 s: only the checks run. The checks grew by about 0.6 s because
  they now include the native freshness check (host source fingerprint and plugin times), which Rebuild used to skip
  under `force`.
- A changed plugin or app file no longer pays the host step (about 42 s); the offline install from the shared store
  saves about 2 s of the 8.6 s install. The rest of the install is pnpm linking and copying files into the generation,
  which `rebuild-changed-part` addresses.
- A changed host source still compiles and publishes a new runtime (see the implementation note on D2); it costs what
  it did, plus the new native check.
- Case 1 is unchanged: an empty workspace has no store and no runtime to reuse.

After the review fix, case 2 was measured again (`XRB_BENCH_CASES=1,2`, three runs each, same machine and settings, at
`572a9609` with the fix): case 1 220.4 s, case 2 **2.7 s** (2.7, 2.7, 2.7; checks only). The 0.6 s over 2.1 s is the
contribution check (one worker per selected contribution, here the camera bridge, current or without its device SDK).
Cases 3 and 4 run the same check after components and were not measured again.

Rebuild all with nothing changed, measured on the same copy after the benchmark (three runs of the forced native step,
what Rebuild all runs after the components): host and plugins 11.2, 11.4 and 11.4 s, each run logging
`Host output is unchanged: keeping runtime r-…` (host compile 4.1–4.4 s, runtime publication 1.3–1.4 s, no portable
verification, native plugins 1.5 s). Before this change the same step took 42.5 s.

## Order

This is the second of three rebuild speed changes: `rebuild-benchmark` (#154), `rebuild-skip-current` (#155),
`rebuild-changed-part` (#156). Implement and merge them in that order; each later one starts from the merged
earlier one. The visual overview of all three is `overview.html` in the `rebuild-benchmark` change.
