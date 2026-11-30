# Design

## Context

`copyAppRuntime` vendors `packages/runtime` into every embedded working generation as `.app-runtime`, and
`assertAppRuntime` checks that copy against the core by file list and hashes before use. The dev server runs from the
generation (`corepack pnpm run dev` in its project folder) and resolves `@app/runtime` to that copy.

## Decisions

- **Mirror, don't alias.** The runtime stays an ordinary local package (no Vite source alias, no app-file change), as
  the app-runtime spec requires. The panel copies changed files into the generation's `.app-runtime` in place;
  renaming or replacing the folder is avoided because the running dev server holds it open.
- **Scope by run, not by install type.** Mirroring is active only between a dev run's start and stop. Installed
  cores change only through Update, which never overlaps a run, so ordinary use never triggers it; no
  "repository development" detection is needed.
- **Exactly the vendoring boundary.** The same file filter as `copyAppRuntime` (`package.json`, `README.md`, `src/`),
  so the mirrored copy is byte-equal to what a fresh generation would contain and `assertAppRuntime` passes.
- **Deletions and new files** follow the core too, within that boundary.

- **Worktree workspace fallback.** Only the relative repository argument `.xrbuild` falls back, only inside a
  linked worktree (its Git dir differs from `git rev-parse --git-common-dir`), and only when the worktree's
  `.xrbuild` is not a private workspace (no Git repository of its own there). The main checkout is the common dir's
  parent. An absolute `--workspace=` path or `XRB_HOME` is never rewritten. The tools that take the same argument
  (`fetch-deps`, `rebuild-host`, `update-cli`) share the resolver.
- **One panel per workspace still holds.** The existing "already running" check now sees the main checkout's panel
  for the same workspace and says so; running both at once still needs `XRB_PANEL_PORT`.

## Risks

- A half-saved file can be mirrored mid-edit; the next save mirrors again (debounced), as a dev server would see it.
- Editors that replace files atomically emit rename events; the watcher re-reads the path rather than trusting the
  event type.
