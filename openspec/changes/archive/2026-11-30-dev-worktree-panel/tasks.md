# Tasks

## 1. Embedded dev runs follow core runtime edits live

- [x] 1.1 Add a runtime mirror that watches the core's `packages/runtime` with the vendoring file filter and writes changed, added and removed files into a target `.app-runtime`.
- [x] 1.2 Start the mirror when an embedded app's dev run starts with a vendored runtime, stop it when the run stops, and log the link and each mirrored file.
- [x] 1.3 Cover mirroring, the file filter, removal and stop in control-panel tests.

## 2. A mirrored generation stays valid for the next Run and Build

- [x] 2.1 Verify the next Run, Build and working-copy refresh accept a generation whose runtime was mirrored, without a rebuild or integrity error.
- [x] 2.2 Cover that a custom project's own `runtime/` copy and app sources are never written by the mirror.
- [x] 2.3 Document the behaviour in `docs/development.md`.

## 3. A development worktree panel uses the main checkout's private workspace

- [x] 3.1 Resolve `--workspace=.xrbuild` in a linked worktree without its own private workspace to the main checkout's `.xrbuild`, shared by the panel and the repository CLI tools.
- [x] 3.2 Log the chosen workspace and the reason at panel start.
- [x] 3.3 Cover worktree fallback, main checkout, worktree with its own workspace and absolute paths in env tests.
