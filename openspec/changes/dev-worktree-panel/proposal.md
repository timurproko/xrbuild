# Proposal

## Why

An embedded app run with **Dev server** checked hot-reloads its own sources, but not the core runtime it uses
(`@app/runtime`: SDK, React bindings, UI kit and themes). Each working generation holds a frozen copy of
`packages/runtime`, so an edit to the core runtime reaches a running app only after a rebuild and a new generation.
Visual work on the UI kit (themes, controls) then costs a rebuild per adjustment.

Separately, a repository-development panel started in a development worktree (`pnpm panel:repo`) resolves
`--workspace=.xrbuild` inside the worktree, where no private workspace exists. Its panel then lacks every private
plugin (displays, hand trackers, platforms) until someone points it at the main checkout's workspace by hand.

## What Changes

- While an embedded app runs with Dev server checked, the panel watches the core's `packages/runtime` and mirrors
  each changed runtime file (`package.json`, `README.md`, `src/`) into that run's working-generation runtime copy, so
  the dev server hot-reloads it.
- The mirrored copy always equals the current core runtime, so the next Run, Build or refresh accepts that generation
  without a rebuild or an integrity error.
- Nothing else is mirrored: app sources, personal edits and a custom project's own `runtime/` copy are never touched.
  Built (non-dev) runs and packaging keep using frozen copies.
- The run log names the live runtime link when the run starts and each mirrored file.
- In a linked Git worktree whose own `.xrbuild` is not a private workspace, the repository workspace argument
  (`--workspace=.xrbuild`, used by `panel:repo`, `host:repo`, `update:repo` and `fetch-deps:repo`) resolves to the main
  checkout's `.xrbuild`, so every private plugin is available without manual setup. The panel logs which workspace it
  chose and why. A worktree that has its own private workspace keeps it.

## Capabilities

### Modified Capabilities

- `control-panel`: embedded dev runs follow core runtime edits live; development worktrees use the main checkout's private workspace.
