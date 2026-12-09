## Context

The accepted design is decision D0 of `openspec/changes/third-party-vendored/design.md` (draft PR 173). This change
implements D0 only; PR 173 lands after it.

## Goals / Non-Goals

**Goals:** fetched core native binaries live under the git-ignored `.cache/native-deps/`; one JavaScript helper spells
the path; existing checkouts, task worktrees and pool slots move their files once without downloading again.

**Non-Goals:** any name-guard change; a tracked or vendored `third_party/`; the private workspace's own
`third_party/`; Desktop setup generations under `build/native-deps/`.

## Decisions

- **Layout.** `.cache/native-deps/{cef,nlohmann,.downloads,hand-tracking/sensor}`. `.downloads` replaces
  `third_party/.cache`.
- **One helper.** `coreNativeDepsDir(repo)` exported from `tools/fetch-deps`; TypeScript callers import it.
- **CMake.** Defaults of `XRB_THIRD_PARTY` (host, provider-session, plugin-sdk tests, prerequisite tests) and
  `XRB_CORE_THIRD_PARTY` (input-hands) become `<root>/.cache/native-deps`; names stay so workspace plugin CMake files
  keep working. A missing `nlohmann/nlohmann/json.hpp` fails with "run pnpm fetch-deps".
- **Panel.** `-DXRB_CORE_THIRD_PARTY`, bundled plugins' `dependencyRoot` and the native-dependency developer fallback
  use the helper; workspace plugins keep `<workspace>/third_party`. Host artifacts list `.cache` as a product folder.
- **Worktrees.** `tools/worktree` junction-links the primary checkout's `.cache/native-deps` entries into a new
  working copy instead of `third_party/` entries.
- **CI.** Cache path `.cache/native-deps`, key prefix `native-deps-` (one fresh download).
- **Migration.** `migrateLegacyNativeDeps(repo)` runs first in `pnpm fetch-deps`, `pnpm worktree add` and the panel's
  native dependency resolution. For each untracked `third_party/` entry except `README.md`: rename into
  `.cache/native-deps/<name>` (`.cache` → `.downloads`) when the target is absent, printing one line; recreate a
  junction as a link to the primary checkout's new location; when both exist change nothing and warn naming both.
  It never deletes and never touches a tracked path. Hashes are verified as usual afterwards.

## Risks / Trade-offs

- Hand-configured CMake build folders keep a cached old `XRB_THIRD_PARTY` → docs say to delete `CMakeCache.txt` or
  pass `-DXRB_THIRD_PARTY=` once; the panel always passes it explicitly.
- Rename fails across volumes → only same-checkout moves happen; a failure is reported and nothing is deleted.
