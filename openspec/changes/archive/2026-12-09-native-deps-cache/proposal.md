## Why

`third_party/` mixes two things: hash-pinned native binaries that `pnpm fetch-deps` downloads, and the folder name
that the vendored-material change (PR 173) wants for committed upstream material. Fetched files belong in the
git-ignored `.cache/`, so `third_party/` can become tracked later without a second meaning.

## What Changes

- The core native dependency root moves from `third_party/` to `.cache/native-deps/` (`cef/`, `nlohmann/`,
  `.downloads/` as the download cache, `hand-tracking/sensor/` for the reviewed device SDK).
- One helper `coreNativeDepsDir(repo)` in `tools/fetch-deps` spells the path; fetch-deps, the panel (host build,
  extension catalog, native-dependency developer fallback, host artifacts), worktree linking, CMake defaults
  (variable names `XRB_THIRD_PARTY` / `XRB_CORE_THIRD_PARTY` kept), the hand-tracking sample, tsconfig and CI use it.
- `migrateLegacyNativeDeps(repo)` moves existing untracked `third_party/` entries into the new root without a
  re-download, from `pnpm fetch-deps`, `pnpm worktree add` and the panel's dependency resolution.
- Unchanged: the private workspace's own `third_party/`, `-DXRB_THIRD_PARTY` for workspace plugins, and Desktop
  setup generations under `build/native-deps/`. No name-guard change and no vendored area (PR 173).

## Capabilities

### New Capabilities

### Modified Capabilities

- `build-pipeline`: where fetched core native dependencies live, and their one-time migration.

## Impact

`tools/fetch-deps`, `tools/worktree`, `packages/control-panel` (host build, catalog, native dependencies, host
artifacts), native CMake defaults, the hand-tracking sample, `tsconfig.json`, `.github/workflows/ci.yml`, tests
and docs. CI downloads native dependencies once under the new cache key.
