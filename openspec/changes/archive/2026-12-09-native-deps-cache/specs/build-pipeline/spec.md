## ADDED Requirements

### Requirement: Fetched core native dependencies live in the ignored cache
`pnpm fetch-deps` SHALL place hash-pinned core native dependencies and their download cache under the git-ignored `.cache/native-deps/`, and every core build, panel and worktree reader SHALL take that root from one helper. Workspace plugins SHALL keep `<workspace>/third_party/`.

#### Scenario: Fresh checkout
- **WHEN** `pnpm fetch-deps` runs in a checkout without native dependencies
- **THEN** `cef/`, `nlohmann/` and the `.downloads/` cache appear under `.cache/native-deps/` and nothing is written to `third_party/`

#### Scenario: Default CMake configure
- **WHEN** the host is configured without `-DXRB_THIRD_PARTY`
- **THEN** it uses `.cache/native-deps`, and fails with a message naming `pnpm fetch-deps` when the dependencies are missing

### Requirement: Existing native dependencies move without a re-download
`pnpm fetch-deps`, `pnpm worktree add` and the panel's native dependency resolution SHALL first move each untracked legacy `third_party/` dependency entry into `.cache/native-deps/` when its target is absent. The move SHALL never delete, never touch tracked files and SHALL recreate a junction as a link.

#### Scenario: Checkout with legacy dependencies
- **WHEN** `third_party/cef` and `third_party/.cache` exist and `.cache/native-deps/` does not
- **THEN** they are renamed to `.cache/native-deps/cef` and `.cache/native-deps/.downloads`, one line is printed for each, and hash verification reuses them without downloading

#### Scenario: Entry in both places
- **WHEN** `third_party/nlohmann` and `.cache/native-deps/nlohmann` both exist
- **THEN** neither is changed or deleted and one warning names both paths
