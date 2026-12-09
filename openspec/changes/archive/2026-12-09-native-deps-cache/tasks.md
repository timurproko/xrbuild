## 1. Fetched native dependencies live in `.cache/native-deps/`

- [x] 1.1 Add `coreNativeDepsDir(repo)` to `tools/fetch-deps` and move the core group root and download cache (`.downloads`), with tests.
- [x] 1.2 Point the CMake defaults of `XRB_THIRD_PARTY` and `XRB_CORE_THIRD_PARTY` at `.cache/native-deps` with a "run pnpm fetch-deps" check.
- [x] 1.3 Use the helper in `host-build.ts`, `extension-catalog.ts`, the `native-dependencies.ts` developer fallback and `host-artifacts.ts`, with moved test fixtures.
- [x] 1.4 Move the hand-tracking sample's device SDK path and forbidden state roots, `tsconfig.json` exclude and the CI cache path and key.

## 2. Existing checkouts migrate without a re-download

- [x] 2.1 Add `migrateLegacyNativeDeps(repo)`: rename untracked entries, recreate junctions as links, warn when both exist, never delete or touch tracked paths, with tests.
- [x] 2.2 Run it from `pnpm fetch-deps`, `pnpm worktree add` and the panel's native dependency resolution; link `.cache/native-deps` entries in new worktrees, with tests.

## 3. Docs describe the new location

- [x] 3.1 Update `README.md`, `docs/development.md`, `docs/desktop-setup.md`, `docs/calibration.md`, `docs/workspace-split.md`, `docs/embedded-extensions.md`, the input-hands README and DEVELOPMENT, and `third_party/README.md`.
