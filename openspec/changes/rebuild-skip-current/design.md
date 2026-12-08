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

## Measured results

Added during implementation: the benchmark's five cases before and after each decision.

## Order

This is the second of three rebuild speed changes: `rebuild-benchmark` (#154), `rebuild-skip-current` (#155),
`rebuild-changed-part` (#156). Implement and merge them in that order; each later one starts from the merged
earlier one. The visual overview of all three is `overview.html` in the `rebuild-benchmark` change.
